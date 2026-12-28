import asyncio
import json
import logging
from typing import TypeVar

from google import genai
from google.genai import types
from pydantic import BaseModel

from app.core.config import get_settings

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


class GeminiConfigurationError(RuntimeError):
    """Raised when a user-owned Gemini API key is missing or rejected."""


class GeminiGenerationError(RuntimeError):
    """Raised when a configured Gemini request fails after all retries."""


def _get_client(api_key: str | None = None) -> genai.Client:
    if not api_key:
        raise GeminiConfigurationError(
            "A user-owned Gemini API key is not configured."
        )
    return genai.Client(api_key=api_key)


async def validate_gemini_key(api_key: str) -> bool:
    """Validate a user-owned key without persisting or logging the credential."""
    if not api_key or len(api_key.strip()) < 20:
        raise GeminiConfigurationError("Enter a valid Gemini API key.")
    client = _get_client(api_key.strip())
    settings = get_settings()
    try:
        await asyncio.to_thread(
            client.models.generate_content,
            model=settings.GEMINI_MODEL,
            contents="Reply with exactly: OK",
        )
        return True
    except Exception as exc:
        error_text = str(exc)
        if "401" in error_text or "403" in error_text or "UNAUTHENTICATED" in error_text or "PERMISSION_DENIED" in error_text:
            raise GeminiConfigurationError("Gemini rejected the API key.") from exc
        raise GeminiGenerationError("Gemini could not be reached for validation.") from exc


async def generate_structured(
    prompt: str,
    response_model: type[T],
    system_instruction: str = "",
    temperature: float = 0.2,
    max_retries: int = 3,
    api_key: str | None = None,
) -> T:
    """Call Gemini with strict structured JSON output and exponential backoff retries."""
    settings = get_settings()
    client = _get_client(api_key)

    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=response_model,
        temperature=temperature,
        system_instruction=system_instruction or None,
    )

    last_error: Exception | None = None
    for attempt in range(max_retries):
        try:
            response = await asyncio.to_thread(
                client.models.generate_content,
                model=settings.GEMINI_MODEL,
                contents=prompt,
                config=config,
            )
            if response.parsed is not None and isinstance(response.parsed, response_model):
                return response.parsed
            raw_text = (response.text or "").strip()
            data = json.loads(raw_text)
            return response_model.model_validate(data)
        except GeminiConfigurationError:
            raise
        except Exception as exc:
            error_text = str(exc)
            if "401" in error_text or "403" in error_text or "UNAUTHENTICATED" in error_text or "PERMISSION_DENIED" in error_text:
                raise GeminiConfigurationError(
                    "Gemini rejected the configured credentials."
                ) from exc
            last_error = exc
            wait_s = 1.5 * (2**attempt)
            logger.warning(
                "Gemini call failed (attempt %d/%d): %s. Retrying in %.1fs",
                attempt + 1,
                max_retries,
                exc,
                wait_s,
            )
            await asyncio.sleep(wait_s)

    raise GeminiGenerationError(
        f"Gemini structured generation failed after {max_retries} attempts: {last_error}"
    )


async def generate_structured_from_image(
    prompt: str,
    image_bytes: bytes,
    mime_type: str,
    response_model: type[T],
    system_instruction: str = "",
    temperature: float = 0.0,
    max_retries: int = 3,
    api_key: str | None = None,
) -> T:
    """Call Gemini multimodal vision with strict structured JSON output (for resume images)."""
    settings = get_settings()
    client = _get_client(api_key)

    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=response_model,
        temperature=temperature,
        system_instruction=system_instruction or None,
    )
    contents = [
        types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
        prompt,
    ]

    last_error: Exception | None = None
    for attempt in range(max_retries):
        try:
            response = await asyncio.to_thread(
                client.models.generate_content,
                model=settings.GEMINI_MODEL,
                contents=contents,
                config=config,
            )
            if response.parsed is not None and isinstance(response.parsed, response_model):
                return response.parsed
            raw_text = (response.text or "").strip()
            data = json.loads(raw_text)
            return response_model.model_validate(data)
        except GeminiConfigurationError:
            raise
        except Exception as exc:
            error_text = str(exc)
            if "401" in error_text or "403" in error_text or "UNAUTHENTICATED" in error_text or "PERMISSION_DENIED" in error_text:
                raise GeminiConfigurationError(
                    "Gemini rejected the configured credentials."
                ) from exc
            last_error = exc
            wait_s = 1.5 * (2**attempt)
            logger.warning(
                "Gemini vision call failed (attempt %d/%d): %s. Retrying in %.1fs",
                attempt + 1,
                max_retries,
                exc,
                wait_s,
            )
            await asyncio.sleep(wait_s)

    raise GeminiGenerationError(
        f"Gemini vision extraction failed after {max_retries} attempts: {last_error}"
    )
