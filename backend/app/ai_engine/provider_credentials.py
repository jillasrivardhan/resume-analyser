from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decrypt_provider_key
from app.models.database import ProviderCredential


async def get_active_provider_key(
    db: AsyncSession,
    user_id: str,
    provider: str = "gemini",
) -> str | None:
    credential = await db.scalar(
        select(ProviderCredential).where(
            ProviderCredential.user_id == user_id,
            ProviderCredential.provider == provider,
            ProviderCredential.is_active.is_(True),
        )
    )
    if not credential:
        return None
    try:
        return decrypt_provider_key(credential.encrypted_api_key)
    except RuntimeError:
        return None


def mark_provider_validated(credential: ProviderCredential) -> None:
    credential.is_active = True
    credential.last_validation_at = datetime.now(timezone.utc)
