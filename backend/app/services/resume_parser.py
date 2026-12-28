import io
import logging
import re
from pathlib import Path

import pymupdf
from docx import Document

from app.schemas.resume import (
    ContactInfo,
    EducationItem,
    ExperienceItem,
    ExtraSection,
    GeminiResumeSchema,
    ProjectItem,
    ResumeSchema,
)
from app.services.gemini_client import (
    GeminiConfigurationError,
    GeminiGenerationError,
    generate_structured,
    generate_structured_from_image,
)

logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}
ALLOWED_UPLOAD_MIME_TYPES: dict[str, set[str]] = {
    ".pdf": {"application/pdf"},
    ".docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
    ".txt": {"text/plain", "application/octet-stream"},
    ".png": {"image/png"},
    ".jpg": {"image/jpeg"},
    ".jpeg": {"image/jpeg"},
    ".webp": {"image/webp"},
}
IMAGE_MIME_TYPES: dict[str, str] = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
}


class ResumeParseError(ValueError):
    """Raised when an uploaded resume file cannot be parsed."""


def _ocr_image_bytes(image_bytes: bytes) -> str:
    """Optional local OCR fallback using Tesseract when available."""
    try:
        import pytesseract
        from PIL import Image

        with Image.open(io.BytesIO(image_bytes)) as image:
            text = pytesseract.image_to_string(image)
        return text.strip()
    except Exception as exc:
        logger.warning("Local OCR unavailable: %s", exc)
        return ""


def extract_text_from_bytes(filename: str, content: bytes) -> str:
    """Extract plain text from PDF, DOCX, or TXT bytes with strict validation."""
    if not content:
        raise ResumeParseError("Uploaded file is empty.")

    ext = Path(filename or "resume.txt").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ResumeParseError(f"Unsupported file format '{ext}'. Allowed: PDF, DOCX, TXT.")

    if ext == ".txt":
        text = content.decode("utf-8", errors="replace").strip()
        if not text:
            raise ResumeParseError("Text file contains no readable content.")
        return text

    if ext == ".pdf":
        if not content.startswith(b"%PDF-"):
            raise ResumeParseError("Uploaded PDF has invalid file content.")
        try:
            doc = pymupdf.open(stream=content, filetype="pdf")
            if doc.is_encrypted:
                raise ResumeParseError("Encrypted/password-protected PDFs are not supported.")
            pages = [page.get_text("text") for page in doc]
        except ResumeParseError:
            raise
        except Exception as exc:
            raise ResumeParseError(f"Failed to read PDF: {exc}") from exc

        text = "\n".join(pages).strip()
        if not text:
            ocr_parts: list[str] = []
            for page_number in range(doc.page_count):
                try:
                    page = doc.load_page(page_number)
                    pix = page.get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5), alpha=False)
                    ocr_text = _ocr_image_bytes(pix.tobytes("png"))
                    if ocr_text:
                        ocr_parts.append(ocr_text)
                except Exception as exc:
                    logger.warning("OCR skipped for PDF page %s: %s", page_number + 1, exc)
            doc.close()
            text = "\n".join(ocr_parts).strip()
        if not text:
            raise ResumeParseError(
                "No readable text was found. Add OCR support or upload a text-based PDF, DOCX, TXT, or text image."
            )
        return text

    # .docx
    if not content.startswith(b"PK"):
        raise ResumeParseError("Uploaded DOCX has invalid file content.")
    try:
        doc = Document(io.BytesIO(content))
        parts: list[str] = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_text:
                    parts.append(row_text)
        text = "\n".join(parts).strip()
    except Exception as exc:
        raise ResumeParseError(f"Failed to read DOCX: {exc}") from exc

    if not text:
        raise ResumeParseError("DOCX file contains no readable text.")
    return text


def assign_stable_source_ids(parsed: ResumeSchema) -> ResumeSchema:
    """Ensure every experience, project, and education item has a deterministic source_id."""
    for idx, exp in enumerate(parsed.experience):
        if not exp.source_id:
            exp.source_id = f"resume_exp_{idx + 1}"
    for idx, proj in enumerate(parsed.projects):
        proj.source_type = "resume"
        if not proj.source_id:
            proj.source_id = f"resume_proj_{idx + 1}"
    for idx, edu in enumerate(parsed.education):
        if not edu.source_id:
            edu.source_id = f"resume_edu_{idx + 1}"
    confidence = dict(parsed.field_confidence)
    confidence.setdefault("contact.full_name", 0.9 if parsed.contact.full_name else 0.0)
    confidence.setdefault("contact.email", 0.95 if parsed.contact.email else 0.0)
    confidence.setdefault("skills", 0.85 if parsed.skills else 0.0)
    confidence.setdefault("experience", 0.75 if parsed.experience else 0.0)
    confidence.setdefault("projects", 0.75 if parsed.projects else 0.0)
    confidence.setdefault("education", 0.75 if parsed.education else 0.0)
    parsed.field_confidence = confidence
    return parsed


SECTION_ALIASES: dict[str, str] = {
    "professional summary": "summary",
    "summary": "summary",
    "objective": "summary",
    "profile": "summary",
    "technical skills": "skills",
    "skills": "skills",
    "core competencies": "skills",
    "experience": "experience",
    "work experience": "experience",
    "professional experience": "experience",
    "employment": "experience",
    "projects": "projects",
    "personal projects": "projects",
    "academic projects": "projects",
    "education": "education",
    "certifications": "certifications",
    "certificates": "certifications",
}


def _match_heading(line: str) -> str | None:
    clean = re.sub(r"[:\-–—_]+$", "", line.strip()).strip().lower()
    if clean in SECTION_ALIASES:
        return SECTION_ALIASES[clean]
    # Recognize all-caps custom headings (e.g. "GITHUB & TECHNICAL PROFILE", "ADDITIONAL STRENGTHS")
    stripped = line.strip()
    if (
        2 <= len(stripped) <= 50
        and stripped.upper() == stripped
        and any(c.isalpha() for c in stripped)
        and "|" not in stripped
        and "@" not in stripped
        and not stripped.startswith(("•", "-", "*"))
    ):
        return f"extra:{stripped}"
    return None


def _parse_projects_lines(lines: list[str]) -> list[ProjectItem]:
    projects: list[ProjectItem] = []
    current: ProjectItem | None = None

    for line in lines:
        s = line.strip()
        if not s:
            continue
        if s.startswith(("•", "-", "*")):
            bullet = s.lstrip("•-* ").strip()
            if current is None:
                current = ProjectItem(source_type="resume", name="Project")
                projects.append(current)
            if bullet:
                current.bullets.append(bullet)
        elif re.match(r"^(?:github|repo|url|link)\s*:\s*(https?://\S+)", s, re.I):
            url_m = re.search(r"(https?://\S+)", s)
            if current and url_m:
                current.url = url_m.group(1)
        elif "|" in s and current is not None and not current.tech_stack and not current.bullets:
            current.tech_stack = [t.strip() for t in s.split("|") if t.strip()]
        elif current is not None and current.bullets and s[0].islower():
            # Continuation of wrapped PDF bullet line
            current.bullets[-1] = f"{current.bullets[-1]} {s}"
        else:
            # New project title
            current = ProjectItem(source_type="resume", name=s)
            projects.append(current)

    return projects


def _parse_experience_lines(lines: list[str]) -> list[ExperienceItem]:
    items: list[ExperienceItem] = []
    current: ExperienceItem | None = None
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if s.startswith(("•", "-", "*")):
            bullet = s.lstrip("•-* ").strip()
            if current is None:
                current = ExperienceItem(company="Experience", title="Role")
                items.append(current)
            if bullet:
                current.bullets.append(bullet)
        elif "|" in s or "—" in s or " - " in s:
            parts = [p.strip() for p in re.split(r"\s*[|—]\s*", s) if p.strip()]
            title = parts[0] if parts else s
            company = parts[1] if len(parts) > 1 else ""
            dates = parts[2] if len(parts) > 2 else ""
            start_d, end_d = "", ""
            if "–" in dates or "-" in dates:
                d_parts = [d.strip() for d in re.split(r"[–-]", dates, maxsplit=1)]
                start_d = d_parts[0]
                end_d = d_parts[1] if len(d_parts) > 1 else ""
            current = ExperienceItem(company=company or title, title=title, start_date=start_d, end_date=end_d)
            items.append(current)
        else:
            current = ExperienceItem(company="", title=s)
            items.append(current)
    return items


def _parse_education_lines(lines: list[str]) -> list[EducationItem]:
    if not lines:
        return []
    items: list[EducationItem] = []
    degree = ""
    field = ""
    institution = ""
    grad = ""
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if not degree and any(k in s.lower() for k in ("bachelor", "master", "b.tech", "m.tech", "b.s", "m.s", "ph.d", "diploma")):
            if "—" in s:
                left, right = [x.strip() for x in s.split("—", 1)]
                degree, field = left, right
            else:
                degree = s
        elif "|" in s and not institution:
            parts = [p.strip() for p in s.split("|")]
            institution = parts[0]
            if len(parts) >= 2:
                grad = parts[-1]
        elif not institution and not s.lower().startswith("relevant coursework"):
            institution = s
    if degree or institution:
        items.append(
            EducationItem(
                institution=institution,
                degree=degree,
                field_of_study=field,
                graduation_date=grad,
            )
        )
    return items


def _heuristic_fallback_parse(raw_text: str) -> ResumeSchema:
    """Section-aware deterministic parser when Gemini is unavailable."""
    lines = [line.strip() for line in raw_text.splitlines() if line.strip()]
    email_match = re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+", raw_text)
    phone_match = re.search(r"(\+?\d[\d\s\-()]{7,}\d)", raw_text)
    github_match = re.search(r"(https?://github\.com/[A-Za-z0-9_.-]+)", raw_text, re.I)
    linkedin_match = re.search(r"(https?://(?:www\.)?linkedin\.com/in/[A-Za-z0-9_.-]+/?)", raw_text, re.I)

    header_lines: list[str] = []
    sections: dict[str, list[str]] = {}
    section_order: list[str] = []
    current_sec: str | None = None

    for line in lines:
        matched = _match_heading(line)
        # Never treat the candidate's own name (first 1-2 lines before any section) as an extra section heading
        if matched and (current_sec is not None or not matched.startswith("extra:")):
            current_sec = matched
            if matched not in sections:
                sections[matched] = []
                section_order.append(matched)
        elif current_sec is None:
            header_lines.append(line)
        else:
            sections[current_sec].append(line)

    full_name = ""
    headline = ""
    location = ""
    for hl in header_lines:
        is_contact_line = "@" in hl or "http" in hl.lower() or bool(re.search(r"\+?\d{7,}", hl))
        if not is_contact_line:
            if not full_name:
                full_name = hl
            elif not headline:
                headline = hl
        elif "|" in hl:
            for part in hl.split("|"):
                p = part.strip()
                if "@" not in p and "http" not in p.lower() and not re.search(r"\+?\d{7,}", p) and len(p) > 3:
                    location = p

    summary = " ".join(sections.get("summary", []))

    skill_categories: dict[str, list[str]] = {}
    skills: list[str] = []
    seen_skills: set[str] = set()
    for sline in sections.get("skills", []):
        if ":" in sline:
            cat, rest = sline.split(":", 1)
            cat_clean = cat.strip()
            items = [x.strip() for x in re.split(r"[,|•]", rest) if x.strip()]
            if items:
                skill_categories[cat_clean] = items
        else:
            items = [x.strip() for x in re.split(r"[,|•]", sline) if x.strip()]
        for it in items:
            if it.lower() not in seen_skills:
                seen_skills.add(it.lower())
                skills.append(it)

    experience = _parse_experience_lines(sections.get("experience", []))
    projects = _parse_projects_lines(sections.get("projects", []))
    education = _parse_education_lines(sections.get("education", []))
    certifications = [c.lstrip("•-* ").strip() for c in sections.get("certifications", []) if c.strip()]

    extra_sections: list[ExtraSection] = []
    normalized_order: list[str] = []
    for sec in section_order:
        if sec.startswith("extra:"):
            title = sec.split(":", 1)[1]
            bullets = [l.lstrip("•-* ").strip() for l in sections[sec] if l.strip()]
            extra_sections.append(ExtraSection(title=title, bullets=bullets))
            normalized_order.append(sec)
        else:
            normalized_order.append(sec)

    return assign_stable_source_ids(
        ResumeSchema(
            contact=ContactInfo(
                full_name=full_name,
                headline=headline,
                email=email_match.group(0) if email_match else "",
                phone=phone_match.group(0).strip() if phone_match else "",
                location=location,
                github=github_match.group(1) if github_match else "",
                linkedin=linkedin_match.group(1) if linkedin_match else "",
            ),
            summary=summary,
            experience=experience,
            projects=projects,
            skills=skills,
            skill_categories=skill_categories,
            education=education,
            certifications=certifications,
            extra_sections=extra_sections,
            section_order=normalized_order or ["summary", "skills", "experience", "projects", "education"],
        )
    )


async def parse_resume_text(
    raw_text: str,
    api_key: str | None = None,
) -> ResumeSchema:
    """Parse raw resume text into a structured ResumeSchema using Gemini with fallback."""
    prompt = f"""Extract the following resume into structured JSON.
Rules:
- Preserve exact company names, job titles, dates, metrics, degrees, and skills.
- Do NOT invent or embellish any details not present in the text.
- Separate bullet points cleanly without leading bullet symbols.
- IMPORTANT: Set `section_order` to match the EXACT top-to-bottom order of sections in this resume (using keys: "summary", "skills", "experience", "projects", "education", "certifications", or "extra:<TITLE>" for any custom section).

RESUME TEXT:
{raw_text[:18000]}
"""
    try:
        parsed_gemini = await generate_structured(
            prompt=prompt,
            response_model=GeminiResumeSchema,
            system_instruction="You are a precise resume parser. Extract only facts explicitly stated in the resume.",
            temperature=0.0,
            api_key=api_key,
        )
        return assign_stable_source_ids(parsed_gemini.to_resume_schema())
    except (GeminiConfigurationError, GeminiGenerationError) as exc:
        logger.warning("Gemini resume parsing unavailable; using local parser: %s", exc)
        return _heuristic_fallback_parse(raw_text)


def _resume_schema_to_plain_text(resume: ResumeSchema) -> str:
    lines: list[str] = []
    c = resume.contact
    if c.full_name:
        lines.append(c.full_name)
    if c.headline:
        lines.append(c.headline)
    contact_line = " | ".join(p for p in [c.location, c.phone, c.email, c.linkedin, c.github] if p)
    if contact_line:
        lines.append(contact_line)
    if resume.summary:
        lines.extend(["PROFESSIONAL SUMMARY", resume.summary])
    if resume.skill_categories:
        lines.append("TECHNICAL SKILLS")
        for cat, items in resume.skill_categories.items():
            lines.append(f"{cat}: {', '.join(items)}")
    elif resume.skills:
        lines.extend(["TECHNICAL SKILLS", ", ".join(resume.skills)])
    if resume.experience:
        lines.append("EXPERIENCE")
        for exp in resume.experience:
            lines.append(f"{exp.title} | {exp.company} ({exp.start_date} - {exp.end_date})")
            lines.extend(f"- {b}" for b in exp.bullets)
    if resume.projects:
        lines.append("PROJECTS")
        for proj in resume.projects:
            lines.append(f"{proj.name} | {', '.join(proj.tech_stack)}")
            lines.extend(f"- {b}" for b in proj.bullets)
            if proj.url:
                lines.append(f"GitHub: {proj.url}")
    if resume.education:
        lines.append("EDUCATION")
        for edu in resume.education:
            lines.append(f"{edu.institution} | {edu.degree} {edu.field_of_study} ({edu.graduation_date})")
    return "\n".join(lines)


async def parse_resume_image(
    filename: str,
    content: bytes,
    api_key: str | None = None,
) -> tuple[str, ResumeSchema]:
    """Extract image resumes with Gemini Vision when available, otherwise use local OCR."""
    ext = Path(filename or "").suffix.lower()
    mime_type = IMAGE_MIME_TYPES.get(ext)
    if not mime_type:
        raise ResumeParseError(f"Unsupported image format '{ext}'. Allowed: PNG, JPG, JPEG, WEBP.")
    if not content:
        raise ResumeParseError("Uploaded image is empty.")

    if not api_key:
        ocr_text = _ocr_image_bytes(content)
        if not ocr_text:
            raise ResumeParseError(
                "Image OCR is unavailable. Install Tesseract or connect your own Gemini key in AI Settings."
            )
        parsed = _heuristic_fallback_parse(ocr_text)
        parsed.field_confidence = {
            **parsed.field_confidence,
            "ocr": 0.65,
            "human_reviewed": 0.0,
        }
        return ocr_text, parsed

    prompt = """Read this resume image carefully and extract EVERY detail into structured JSON.
Rules:
- Preserve exact name, headline, contact details, summary, skill categories, experience, projects (including tech stacks and GitHub URLs), education, certifications, and extra sections (like Relevant Coursework, Languages, Interests).
- Do NOT invent or embellish any details not visible in the image.
- Keep bullet points clean and complete (no broken line wraps).
- IMPORTANT: Set `section_order` to match the EXACT top-to-bottom order of sections visible in the resume image (using keys: "summary", "skills", "experience", "projects", "education", "certifications", or "extra:<TITLE>" for any custom section).
"""
    parsed_gemini = await generate_structured_from_image(
        prompt=prompt,
        image_bytes=content,
        mime_type=mime_type,
        response_model=GeminiResumeSchema,
        system_instruction="You are a precise OCR and resume extraction engine. Extract only facts visible in the image.",
        temperature=0.0,
        api_key=api_key,
    )
    parsed = assign_stable_source_ids(parsed_gemini.to_resume_schema())
    raw_text = _resume_schema_to_plain_text(parsed)
    return raw_text, parsed
