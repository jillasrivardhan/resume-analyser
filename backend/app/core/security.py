import base64
import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.core.config import get_settings

settings = get_settings()
password_hasher = PasswordHasher()


def _get_fernet() -> Fernet:
    raw_key = settings.ENCRYPTION_KEY or settings.JWT_SECRET
    digest = hashlib.sha256(raw_key.encode("utf-8")).digest()
    key = base64.urlsafe_b64encode(digest)
    return Fernet(key)


def encrypt_secret(value: str) -> str:
    if not value:
        return ""
    return _get_fernet().encrypt(value.encode("utf-8")).decode("utf-8")


def decrypt_secret(token: str) -> str:
    if not token:
        return ""
    return _get_fernet().decrypt(token.encode("utf-8")).decode("utf-8")


def _credential_master_key() -> bytes:
    configured = settings.CREDENTIAL_ENCRYPTION_KEY or settings.ENCRYPTION_KEY
    if not configured and settings.LOCAL_DEV_MODE:
        configured = settings.JWT_SECRET
    if not configured:
        raise RuntimeError(
            "CREDENTIAL_ENCRYPTION_KEY must be configured before storing provider credentials."
        )
    return HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=b"resumeforge:credential-encryption:v1",
        info=b"provider-api-key",
    ).derive(configured.encode("utf-8"))


def encrypt_provider_key(value: str) -> str:
    if not value:
        raise ValueError("Provider API key cannot be empty.")
    nonce = os.urandom(12)
    ciphertext = AESGCM(_credential_master_key()).encrypt(
        nonce,
        value.encode("utf-8"),
        b"resumeforge-provider-credential",
    )
    payload = nonce + ciphertext
    return "gcm:v1:" + base64.urlsafe_b64encode(payload).decode("ascii")


def decrypt_provider_key(token: str) -> str:
    if not token:
        return ""
    prefix = "gcm:v1:"
    if not token.startswith(prefix):
        raise RuntimeError("Unsupported provider credential encryption format.")
    payload = base64.urlsafe_b64decode(token[len(prefix):].encode("ascii"))
    if len(payload) < 28:
        raise RuntimeError("Provider credential payload is invalid.")
    nonce, ciphertext = payload[:12], payload[12:]
    plaintext = AESGCM(_credential_master_key()).decrypt(
        nonce,
        ciphertext,
        b"resumeforge-provider-credential",
    )
    return plaintext.decode("utf-8")


def create_access_token(subject: str, extra: dict[str, Any] | None = None) -> str:
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": subject,
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        "type": "access",
        "jti": secrets.token_urlsafe(24),
        "iat": now,
        "exp": now + timedelta(minutes=settings.JWT_EXPIRE_MINUTES),
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def create_oauth_state() -> str:
    now = datetime.now(timezone.utc)
    nonce = secrets.token_urlsafe(32)
    payload = {
        "sub": f"oauth:{nonce}",
        "purpose": "github_oauth",
        "iat": now,
        "exp": now + timedelta(minutes=10),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_oauth_state(state: str) -> bool:
    try:
        payload = jwt.decode(
            state,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
        )
        return payload.get("purpose") == "github_oauth"
    except jwt.PyJWTError:
        return False


def decode_access_token(token: str) -> dict[str, Any] | None:
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
            issuer=settings.JWT_ISSUER,
            audience=settings.JWT_AUDIENCE,
        )
        if payload.get("type") != "access":
            return None
        return payload
    except jwt.PyJWTError:
        return None


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return password_hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def password_needs_rehash(password_hash: str) -> bool:
    return password_hasher.check_needs_rehash(password_hash)


def validate_password(password: str) -> str | None:
    if len(password) < 12:
        return "Password must be at least 12 characters."
    if password.lower() in {"password1234", "qwerty123456", "letmein12345", "changeme1234"}:
        return "Please choose a less commonly used password."
    if not any(char.isupper() for char in password) or not any(char.islower() for char in password):
        return "Password must include uppercase and lowercase letters."
    if not any(char.isdigit() for char in password):
        return "Password must include at least one number."
    return None


def create_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_refresh_jwt(subject: str, family_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": subject,
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        "type": "refresh",
        "jti": secrets.token_urlsafe(24),
        "family": family_id,
        "iat": now,
        "exp": now + timedelta(days=settings.JWT_REFRESH_EXPIRE_DAYS),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_refresh_token(token: str) -> dict[str, Any] | None:
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
            issuer=settings.JWT_ISSUER,
            audience=settings.JWT_AUDIENCE,
        )
        if payload.get("type") != "refresh":
            return None
        return payload
    except jwt.PyJWTError:
        return None
