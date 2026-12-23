import io
from xml.sax.saxutils import escape

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer

from app.schemas.resume import ResumeSchema


def _ordered_sections(resume: ResumeSchema) -> list[str]:
    base = list(resume.section_order or [])
    for default_sec in ["summary", "skills", "experience", "projects", "education", "certifications"]:
        if default_sec not in base:
            base.append(default_sec)
    for extra in resume.extra_sections:
        key = f"extra:{extra.title}"
        if key not in base:
            base.append(key)
    return base


def export_resume_pdf(resume: ResumeSchema) -> bytes:
    """Render a clean, single-column, ATS-parseable PDF preserving the uploaded resume's structure."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=LETTER,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
        topMargin=0.5 * inch,
        bottomMargin=0.5 * inch,
    )

    styles = getSampleStyleSheet()
    name_style = ParagraphStyle(
        "NameHeader",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=17,
        leading=21,
        alignment=TA_CENTER,
        spaceAfter=2,
    )
    headline_style = ParagraphStyle(
        "Headline",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=10,
        leading=13,
        alignment=TA_CENTER,
        spaceAfter=2,
    )
    contact_style = ParagraphStyle(
        "ContactLine",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=12,
        alignment=TA_CENTER,
        spaceAfter=2,
    )
    section_style = ParagraphStyle(
        "SectionHeader",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=10.5,
        leading=13,
        spaceBefore=9,
        spaceAfter=2,
    )
    item_header_style = ParagraphStyle(
        "ItemHeader",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=9.5,
        leading=12.5,
        spaceBefore=4,
        spaceAfter=1,
    )
    italic_sub_style = ParagraphStyle(
        "ItalicSub",
        parent=styles["Normal"],
        fontName="Helvetica-Oblique",
        fontSize=9,
        leading=12,
        spaceAfter=2,
    )
    body_style = ParagraphStyle(
        "BodyTextATS",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.2,
        leading=12.5,
        spaceAfter=2,
    )
    bullet_style = ParagraphStyle(
        "BulletATS",
        parent=body_style,
        leftIndent=12,
        firstLineIndent=-8,
        spaceAfter=1.5,
    )

    story = []
    c = resume.contact
    story.append(Paragraph(escape((c.full_name or "Candidate Resume").upper()), name_style))
    if c.headline:
        story.append(Paragraph(escape(c.headline), headline_style))

    line1 = [p for p in [c.phone, c.email, c.location] if p]
    if line1:
        story.append(Paragraph(escape(" | ".join(line1)), contact_style))

    line2 = []
    if c.github:
        line2.append(f"GitHub: {c.github}")
    if c.linkedin:
        line2.append(f"LinkedIn: {c.linkedin}")
    if c.website:
        line2.append(c.website)
    if line2:
        story.append(Paragraph(escape(" | ".join(line2)), contact_style))

    story.append(Spacer(1, 4))

    def add_section(title: str) -> None:
        story.append(Paragraph(escape(title.upper()), section_style))
        story.append(HRFlowable(width="100%", thickness=0.6, spaceAfter=4))

    extra_map = {f"extra:{e.title}": e for e in resume.extra_sections}
    skill_categories = {
        category: [item.strip() for item in items if item.strip()]
        for category, items in resume.skill_categories.items()
        if any(item.strip() for item in items)
    }

    for sec in _ordered_sections(resume):
        if sec == "summary" and resume.summary:
            add_section("Professional Summary")
            story.append(Paragraph(escape(resume.summary), body_style))

        elif sec == "skills" and (skill_categories or resume.skills):
            add_section("Technical Skills")
            if skill_categories:
                for cat, items in skill_categories.items():
                    story.append(
                        Paragraph(f"<b>{escape(cat)}:</b> {escape(', '.join(items))}", body_style)
                    )
            else:
                story.append(Paragraph(escape(", ".join(resume.skills)), body_style))

        elif sec == "experience" and resume.experience:
            add_section("Experience")
            if resume.structure_mode == "sai":
                previous_company = None
                for exp in resume.experience:
                    company = " | ".join(p for p in [exp.company, exp.location] if p)
                    if company and company != previous_company:
                        story.append(Paragraph(escape(company), item_header_style))
                    dates = " – ".join(p for p in [exp.start_date, exp.end_date] if p)
                    role = exp.title + (f" ({dates})" if dates else "")
                    if role:
                        story.append(Paragraph(escape(role), italic_sub_style))
                    for b in exp.bullets:
                        story.append(Paragraph(f"• {escape(b)}", bullet_style))
                    previous_company = company
            else:
                for exp in resume.experience:
                    dates = " – ".join(p for p in [exp.start_date, exp.end_date] if p)
                    header = f"{exp.title} | {exp.company}" if exp.company else exp.title
                    if dates:
                        header += f" ({dates})"
                    story.append(Paragraph(escape(header), item_header_style))
                    for b in exp.bullets:
                        story.append(Paragraph(f"• {escape(b)}", bullet_style))

        elif sec == "projects" and resume.projects:
            add_section("Projects")
            for proj in resume.projects:
                stack_str = f" | <i>{escape(', '.join(proj.tech_stack[:6]))}</i>" if proj.tech_stack else ""
                story.append(Paragraph(f"<b>{escape(proj.name)}</b>{stack_str}", item_header_style))
                for b in proj.bullets:
                    story.append(Paragraph(f"• {escape(b)}", bullet_style))
                if proj.url:
                    story.append(Paragraph(f"GitHub: {escape(proj.url)}", body_style))

        elif sec == "education" and resume.education:
            add_section("Education")
            for edu in resume.education:
                deg = " — ".join(p for p in [edu.degree, edu.field_of_study] if p)
                story.append(Paragraph(escape(deg), item_header_style))
                inst_line = " | ".join(p for p in [edu.institution, edu.graduation_date] if p)
                if edu.gpa:
                    inst_line = " | ".join(p for p in [inst_line, f"GPA: {edu.gpa}"] if p)
                if inst_line:
                    story.append(Paragraph(escape(inst_line), body_style))

        elif sec == "certifications" and resume.certifications:
            add_section("Certifications")
            story.append(Paragraph(escape(", ".join(resume.certifications)), body_style))

        elif sec in extra_map:
            ex = extra_map[sec]
            if ex.bullets:
                add_section(ex.title)
                for b in ex.bullets:
                    story.append(Paragraph(f"• {escape(b)}", bullet_style))

    story.append(Spacer(1, 4))
    doc.build(story)
    return buffer.getvalue()


def export_resume_docx(resume: ResumeSchema) -> bytes:
    """Render a clean, single-column, ATS-parseable DOCX preserving the uploaded resume's structure."""
    doc = Document()
    for section in doc.sections:
        section.top_margin = Inches(0.5)
        section.bottom_margin = Inches(0.5)
        section.left_margin = Inches(0.6)
        section.right_margin = Inches(0.6)

    c = resume.contact
    name_p = doc.add_paragraph()
    name_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    name_run = name_p.add_run((c.full_name or "Candidate Resume").upper())
    name_run.bold = True
    name_run.font.size = Pt(16)
    name_run.font.name = "Calibri"

    if c.headline:
        hp = doc.add_paragraph()
        hp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        hr = hp.add_run(c.headline)
        hr.bold = True
        hr.font.size = Pt(10.5)

    line1 = [p for p in [c.phone, c.email, c.location] if p]
    if line1:
        cp = doc.add_paragraph(" | ".join(line1))
        cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cp.runs[0].font.size = Pt(9.5)
        cp.runs[0].font.color.rgb = RGBColor(70, 70, 70)

    line2 = []
    if c.github:
        line2.append(f"GitHub: {c.github}")
    if c.linkedin:
        line2.append(f"LinkedIn: {c.linkedin}")
    if line2:
        cp2 = doc.add_paragraph(" | ".join(line2))
        cp2.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cp2.runs[0].font.size = Pt(9.5)
        cp2.runs[0].font.color.rgb = RGBColor(70, 70, 70)

    def add_heading(title: str) -> None:
        h = doc.add_paragraph()
        h.paragraph_format.space_before = Pt(8)
        h.paragraph_format.space_after = Pt(2)
        r = h.add_run(title.upper())
        r.bold = True
        r.font.size = Pt(11)
        r.font.name = "Calibri"

    extra_map = {f"extra:{e.title}": e for e in resume.extra_sections}
    skill_categories = {
        category: [item.strip() for item in items if item.strip()]
        for category, items in resume.skill_categories.items()
        if any(item.strip() for item in items)
    }

    for sec in _ordered_sections(resume):
        if sec == "summary" and resume.summary:
            add_heading("Professional Summary")
            p = doc.add_paragraph(resume.summary)
            p.runs[0].font.size = Pt(10)

        elif sec == "skills" and (skill_categories or resume.skills):
            add_heading("Technical Skills")
            if skill_categories:
                for cat, items in skill_categories.items():
                    sp = doc.add_paragraph()
                    sp.paragraph_format.space_after = Pt(2)
                    cr = sp.add_run(f"{cat}: ")
                    cr.bold = True
                    cr.font.size = Pt(10)
                    vr = sp.add_run(", ".join(items))
                    vr.font.size = Pt(10)
            else:
                p = doc.add_paragraph(", ".join(resume.skills))
                p.runs[0].font.size = Pt(10)

        elif sec == "experience" and resume.experience:
            add_heading("Experience")
            if resume.structure_mode == "sai":
                previous_company = None
                for exp in resume.experience:
                    company = " | ".join(p for p in [exp.company, exp.location] if p)
                    if company and company != previous_company:
                        hp = doc.add_paragraph()
                        hp.paragraph_format.space_before = Pt(4)
                        hp.paragraph_format.space_after = Pt(1)
                        hr = hp.add_run(company)
                        hr.bold = True
                        hr.font.size = Pt(10.5)
                    dates = " – ".join(p for p in [exp.start_date, exp.end_date] if p)
                    role = exp.title + (f" ({dates})" if dates else "")
                    if role:
                        rp = doc.add_paragraph()
                        rr = rp.add_run(role)
                        rr.italic = True
                        rr.font.size = Pt(10)
                    for b in exp.bullets:
                        bp = doc.add_paragraph(b, style="List Bullet")
                        bp.runs[0].font.size = Pt(10)
                    previous_company = company
            else:
                for exp in resume.experience:
                    dates = " – ".join(p for p in [exp.start_date, exp.end_date] if p)
                    header = f"{exp.title} | {exp.company}" + (f" ({dates})" if dates else "")
                    hp = doc.add_paragraph()
                    hp.paragraph_format.space_before = Pt(4)
                    hp.paragraph_format.space_after = Pt(1)
                    hr = hp.add_run(header)
                    hr.bold = True
                    hr.font.size = Pt(10.5)
                    for b in exp.bullets:
                        bp = doc.add_paragraph(b, style="List Bullet")
                        bp.runs[0].font.size = Pt(10)

        elif sec == "projects" and resume.projects:
            add_heading("Projects")
            for proj in resume.projects:
                hp = doc.add_paragraph()
                hp.paragraph_format.space_before = Pt(4)
                hp.paragraph_format.space_after = Pt(1)
                hr = hp.add_run(proj.name)
                hr.bold = True
                hr.font.size = Pt(10.5)
                if proj.tech_stack:
                    sr = hp.add_run(f" | {', '.join(proj.tech_stack[:6])}")
                    sr.italic = True
                    sr.font.size = Pt(9.5)
                for b in proj.bullets:
                    bp = doc.add_paragraph(b, style="List Bullet")
                    bp.runs[0].font.size = Pt(10)
                if proj.url:
                    up = doc.add_paragraph(f"GitHub: {proj.url}")
                    up.runs[0].font.size = Pt(9.5)

        elif sec == "education" and resume.education:
            add_heading("Education")
            for edu in resume.education:
                deg = " — ".join(p for p in [edu.degree, edu.field_of_study] if p)
                ep = doc.add_paragraph()
                er = ep.add_run(deg)
                er.bold = True
                er.font.size = Pt(10)
                inst_line = " | ".join(p for p in [edu.institution, edu.graduation_date] if p)
                if edu.gpa:
                    inst_line = " | ".join(p for p in [inst_line, f"GPA: {edu.gpa}"] if p)
                if inst_line:
                    ip = doc.add_paragraph(inst_line)
                    ip.runs[0].font.size = Pt(10)

        elif sec == "certifications" and resume.certifications:
            add_heading("Certifications")
            cp = doc.add_paragraph(", ".join(resume.certifications))
            cp.runs[0].font.size = Pt(10)

        elif sec in extra_map:
            ex = extra_map[sec]
            if ex.bullets:
                add_heading(ex.title)
                for b in ex.bullets:
                    bp = doc.add_paragraph(b, style="List Bullet")
                    bp.runs[0].font.size = Pt(10)

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
