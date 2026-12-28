from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.database import AIUsageRecord


async def record_usage(
    db: AsyncSession,
    user_id: str,
    feature: str,
    success: bool,
    error_code: str = "",
    model_identifier: str = "",
) -> None:
    db.add(AIUsageRecord(
        user_id=user_id,
        provider="gemini",
        feature=feature[:64],
        model_identifier=model_identifier[:128],
        success=success,
        error_code=error_code[:64],
    ))


async def get_usage_summary(db: AsyncSession, user_id: str) -> dict:
    rows = (await db.execute(
        select(
            AIUsageRecord.feature,
            AIUsageRecord.success,
            func.count(AIUsageRecord.id),
        )
        .where(AIUsageRecord.user_id == user_id)
        .group_by(AIUsageRecord.feature, AIUsageRecord.success)
    )).all()

    by_feature: dict[str, dict[str, int]] = {}
    total = 0
    successful = 0
    for feature, success, count in rows:
        state = "success" if success else "failure"
        by_feature.setdefault(feature, {"success": 0, "failure": 0})[state] = count
        total += count
        successful += count if success else 0
    return {
        "total_requests": total,
        "successful_requests": successful,
        "failed_requests": total - successful,
        "by_feature": by_feature,
    }
