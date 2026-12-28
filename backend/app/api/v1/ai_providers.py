from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.db import get_db
from app.core.security import decrypt_provider_key, encrypt_provider_key
from app.models.database import ProviderCredential, User
from app.ai_engine.usage import get_usage_summary, record_usage
from app.services.gemini_client import (
    GeminiConfigurationError,
    GeminiGenerationError,
    validate_gemini_key,
)

router = APIRouter(prefix="/ai-providers", tags=["ai-providers"])


class ProviderConnectRequest(BaseModel):
    provider: str = Field(default="gemini", pattern=r"^gemini$")
    api_key: str = Field(min_length=20, max_length=512)


class ProviderStatus(BaseModel):
    provider: str
    connected: bool
    active: bool
    last_validation_at: datetime | None = None
    key_hint: str | None = None


class AIUsageSummary(BaseModel):
    total_requests: int
    successful_requests: int
    failed_requests: int
    by_feature: dict[str, dict[str, int]]


def _safe_status(credential: ProviderCredential | None) -> dict:
    key_hint = None
    if credential:
        try:
            key = decrypt_provider_key(credential.encrypted_api_key)
            key_hint = f"...{key[-4:]}" if len(key) > 4 else "...."
        except RuntimeError:
            key_hint = None
    return {
        "provider": credential.provider if credential else "gemini",
        "connected": bool(credential and credential.is_active),
        "active": bool(credential and credential.is_active),
        "last_validation_at": credential.last_validation_at if credential else None,
        "key_hint": key_hint,
    }


async def _get_gemini_credential(db: AsyncSession, user_id: str) -> ProviderCredential | None:
    return await db.scalar(
        select(ProviderCredential).where(
            ProviderCredential.user_id == user_id,
            ProviderCredential.provider == "gemini",
        )
    )


@router.get("", response_model=list[ProviderStatus])
async def list_ai_providers(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    credential = await _get_gemini_credential(db, user.id)
    return [ProviderStatus(**_safe_status(credential))]


@router.get("/status", response_model=ProviderStatus)
async def ai_provider_status(
    provider: str = "gemini",
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if provider != "gemini":
        raise HTTPException(status_code=404, detail="Provider is not supported.")
    credential = await _get_gemini_credential(db, user.id)
    return ProviderStatus(**_safe_status(credential))


@router.get("/usage", response_model=AIUsageSummary)
async def ai_usage(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return AIUsageSummary(**await get_usage_summary(db, user.id))


@router.post("/connect", response_model=ProviderStatus)
async def connect_ai_provider(
    body: ProviderConnectRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        await validate_gemini_key(body.api_key)
    except GeminiConfigurationError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    except GeminiGenerationError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    credential = await _get_gemini_credential(db, user.id)
    if credential:
        credential.encrypted_api_key = encrypt_provider_key(body.api_key)
        credential.encryption_key_version = "gcm:v1"
        credential.is_active = True
        credential.last_validation_at = datetime.now(timezone.utc)
    else:
        credential = ProviderCredential(
            user_id=user.id,
            provider="gemini",
            encrypted_api_key=encrypt_provider_key(body.api_key),
            encryption_key_version="gcm:v1",
            is_active=True,
            last_validation_at=datetime.now(timezone.utc),
        )
        db.add(credential)
    await record_usage(db, user.id, "provider_connect", True)
    await db.commit()
    await db.refresh(credential)
    return ProviderStatus(**_safe_status(credential))


@router.post("/validate", response_model=ProviderStatus)
async def validate_ai_provider(
    body: ProviderConnectRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        await validate_gemini_key(body.api_key)
    except GeminiConfigurationError as exc:
        await record_usage(db, user.id, "provider_test", False, "invalid_key")
        await db.commit()
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except GeminiGenerationError as exc:
        await record_usage(db, user.id, "provider_test", False, "provider_error")
        await db.commit()
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    credential = await _get_gemini_credential(db, user.id)
    if not credential:
        raise HTTPException(status_code=404, detail="Connect this provider before validation.")
    credential.last_validation_at = datetime.now(timezone.utc)
    await record_usage(db, user.id, "provider_test", True)
    await db.commit()
    await db.refresh(credential)
    return ProviderStatus(**_safe_status(credential))


@router.post("/{provider}/test")
async def test_ai_provider(
    provider: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if provider != "gemini":
        raise HTTPException(status_code=404, detail="Provider is not supported.")
    credential = await _get_gemini_credential(db, user.id)
    if not credential or not credential.is_active:
        raise HTTPException(status_code=409, detail="Gemini is not connected.")
    try:
        api_key = decrypt_provider_key(credential.encrypted_api_key)
        await validate_gemini_key(api_key)
    except (RuntimeError, GeminiConfigurationError) as exc:
        await record_usage(db, user.id, "provider_test", False, "invalid_key")
        await db.commit()
        raise HTTPException(status_code=422, detail="The stored Gemini key is invalid or unavailable.") from exc
    except GeminiGenerationError as exc:
        await record_usage(db, user.id, "provider_test", False, "provider_error")
        await db.commit()
        raise HTTPException(status_code=502, detail="Gemini could not be reached.") from exc
    credential.last_validation_at = datetime.now(timezone.utc)
    await db.commit()
    return {"provider": "gemini", "connected": True, "active": True}


@router.delete("/{provider}")
async def disconnect_ai_provider(
    provider: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if provider != "gemini":
        raise HTTPException(status_code=404, detail="Provider is not supported.")
    credential = await _get_gemini_credential(db, user.id)
    if credential:
        await db.delete(credential)
        await db.commit()
    return {"provider": "gemini", "connected": False, "active": False}
