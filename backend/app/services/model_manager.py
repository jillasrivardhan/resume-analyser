from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class ModelProviderConfig:
    primary: Literal["gemini"] = "gemini"
    fallback: Literal["deterministic"] = "deterministic"
    max_retries: int = 3
    timeout_seconds: int = 30


def get_model_provider_config() -> ModelProviderConfig:
    return ModelProviderConfig()
