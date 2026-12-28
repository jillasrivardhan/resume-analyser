from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.config import get_settings
from app.core.db import get_db
from app.models.database import Resume, User
from app.ai_engine.provider_credentials import get_active_provider_key
from app.schemas.resume import ResumeSchema
from app.services.exporter import export_resume_docx, export_resume_pdf
from app.services.resume_parser import (
    ALLOWED_UPLOAD_MIME_TYPES,
    IMAGE_MIME_TYPES,
    ResumeParseError,
    extract_text_from_bytes,
    parse_resume_image,
    parse_resume_text,
)

router = APIRouter(prefix="/resumes", tags=["resumes"])
settings = get_settings()


@router.post("/upload")
async def upload_resume(
    file: UploadFile | None = File(default=None),
    raw_text: str | None = Form(default=None),
    title: str = Form(default="My Resume"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload a PDF/DOCX/TXT/Image resume (PNG/JPG/JPEG/WEBP) or paste raw resume text."""
    extracted_text = ""
    filename = None
    parsed = None
    api_key = await get_active_provider_key(db, user.id, "gemini")

    if file is not None:
        filename = file.filename or "resume.pdf"
        ext = Path(filename).suffix.lower()
        declared_mime = (file.content_type or "").lower()
        if ext not in ALLOWED_UPLOAD_MIME_TYPES:
            raise HTTPException(status_code=415, detail="Unsupported resume file format.")
        if declared_mime and declared_mime not in ALLOWED_UPLOAD_MIME_TYPES[ext]:
            raise HTTPException(status_code=415, detail="Uploaded file MIME type does not match its extension.")
        content = await file.read()
        if len(content) > settings.MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Resume file exceeds 10 MB limit.")
        filename = file.filename or "resume.pdf"
        ext = Path(filename).suffix.lower()
        try:
            if ext in IMAGE_MIME_TYPES:
                extracted_text, parsed = await parse_resume_image(filename, content, api_key=api_key)
            else:
                extracted_text = extract_text_from_bytes(filename, content)
        except ResumeParseError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Failed to process resume: {exc}") from exc
    elif raw_text and raw_text.strip():
        extracted_text = raw_text.strip()
    else:
        raise HTTPException(status_code=400, detail="Provide either a resume file/image or raw_text.")

    if parsed is None:
        parsed = await parse_resume_text(extracted_text, api_key=api_key)

    if file is not None:
        # Follow the exact structure/section order of the uploaded resume file or image
        parsed.structure_mode = "uploaded"
    else:
        # Pasted/typed text uses the clean Deloitte single-column section order
        parsed.structure_mode = "deloitte"
        parsed.section_order = [
            "summary",
            "skills",
            "projects",
            "experience",
            "education",
            "certifications",
        ]

    resume = Resume(
        user_id=user.id,
        title=title,
        source_filename=filename,
        raw_text=extracted_text,
        parsed_json=parsed.model_dump(),
    )
    db.add(resume)
    await db.commit()
    await db.refresh(resume)

    return {
        "resume_id": resume.id,
        "title": resume.title,
        "parsed": parsed.model_dump(),
    }


@router.post("/create")
async def create_resume(
    resume: ResumeSchema,
    user: User = Depends(get_current_user),
):
    """Create a resume from the structured Sai-style form fields."""
    if not resume.contact.full_name.strip():
        raise HTTPException(status_code=422, detail="Enter your full name before creating the resume.")
    resume.structure_mode = "sai"
    resume.section_order = ["summary", "extra:Achievements", "experience", "skills", "education", "projects"]
    return {"resume": resume.model_dump()}


@router.post("/export")
async def export_created_resume(
    resume: ResumeSchema,
    format: str = Query(default="pdf", pattern="^(pdf|docx)$"),
    user: User = Depends(get_current_user),
):
    """Export a newly created standalone resume without attaching it to an analysis job."""
    safe_name = (
        "".join(
            character
            for character in (resume.contact.full_name or "new_resume")
            if character.isalnum() or character in "_- "
        )
        .strip()
        .replace(" ", "_")
        or "new_resume"
    )

    if format == "pdf":
        return Response(
            content=export_resume_pdf(resume),
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.pdf"'},
        )

    return Response(
        content=export_resume_docx(resume),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}.docx"'},
    )


@router.get("/{resume_id}")
async def get_resume(
    resume_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    resume = await db.get(Resume, resume_id)
    if not resume or resume.user_id != user.id:
        raise HTTPException(status_code=404, detail="Resume not found.")
    return {
        "resume_id": resume.id,
        "title": resume.title,
        "parsed": resume.parsed_json,
        "created_at": resume.created_at.isoformat(),
    }


@router.put("/{resume_id}/parsed")
async def update_parsed_resume(
    resume_id: str,
    parsed: ResumeSchema,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Allow the user to review and correct parser-extracted fields before analysis."""
    resume = await db.get(Resume, resume_id)
    if not resume or resume.user_id != user.id:
        raise HTTPException(status_code=404, detail="Resume not found.")
    parsed.field_confidence = {
        **parsed.field_confidence,
        "human_reviewed": 1.0,
    }
    resume.parsed_json = parsed.model_dump()
    await db.commit()
    return {"resume_id": resume.id, "parsed": resume.parsed_json}
