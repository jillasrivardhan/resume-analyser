import json
import time
from typing import Any

from app.core.config import get_settings

settings = get_settings()

_local_cache: dict[str, tuple[float, str]] = {}
_redis_client: Any = None


async def get_redis():
    """Return an async Redis client, or None when running in local dev without Redis."""
    global _redis_client
    if settings.LOCAL_DEV_MODE:
        return None
    if _redis_client is None:
        import redis.asyncio as aioredis

        _redis_client = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
    return _redis_client


async def cache_get_json(key: str) -> Any | None:
    client = await get_redis()
    if client is not None:
        raw = await client.get(key)
        return json.loads(raw) if raw else None

    entry = _local_cache.get(key)
    if not entry:
        return None
    expires_at, raw = entry
    if time.time() > expires_at:
        _local_cache.pop(key, None)
        return None
    return json.loads(raw)


async def cache_set_json(key: str, value: Any, ttl_seconds: int = 1800) -> None:
    raw = json.dumps(value)
    client = await get_redis()
    if client is not None:
        await client.setex(key, ttl_seconds, raw)
        return

    _local_cache[key] = (time.time() + ttl_seconds, raw)
