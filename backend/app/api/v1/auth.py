from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode
import secrets
import re

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import (
    create_access_token,
    create_oauth_state,
    create_refresh_jwt,
    create_refresh_token,
    decode_oauth_state,
    decode_refresh_token,
    encrypt_secret,
    decode_access_token,
    hash_password,
    hash_token,
    password_needs_rehash,
    validate_password,
    verify_password,
)
from app.models.database import (
    EmailVerificationToken,
    PasswordResetToken,
    User,
    UserSession,
    OtpChallenge,
)
from app.services.otp_delivery import OtpDeliveryError, mask_identifier, send_email_otp, send_sms_otp

router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()


COMMON_EMAIL_TYPOS = {
    "gmail.co": "gmail.com",
    "gmail.con": "gmail.com",
    "gmal.com": "gmail.com",
    "gmial.com": "gmail.com",
    "outlook.co": "outlook.com",
    "yahoo.co": "yahoo.com",
    "hotmail.co": "hotmail.com",
}


def normalize_phone(value: str) -> str:
    digits = "".join(char for char in value if char.isdigit())
    if value.strip().startswith("+"):
        return "+" + digits
    if len(digits) == 10:
        return "+1" + digits
    if len(digits) == 12 and digits.startswith("91"):
        return "+" + digits
    if digits:
        return "+" + digits
    return ""


def validate_email_address(value: str) -> str:
    normalized = str(value).strip().lower()
    if len(normalized) > 254 or " " in normalized:
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    if not re.fullmatch(r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}", normalized):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    local, domain = normalized.rsplit("@", 1)
    if local.startswith(".") or local.endswith(".") or ".." in local:
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    if domain in COMMON_EMAIL_TYPOS:
        raise HTTPException(
            status_code=422,
            detail=f"Did you mean @{COMMON_EMAIL_TYPOS[domain]}?",
        )
    if domain.startswith("-") or domain.endswith("-") or ".." in domain:
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    return normalized


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=255)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=32)
    location: str = Field(default="", max_length=255)
    age: int | None = Field(default=None, ge=13, le=120)
    education_level: str = Field(default="", max_length=255)
    password: str = Field(min_length=12, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=32)
    password: str = Field(max_length=128)
    remember_device: bool = False


class VerifyOtpRequest(BaseModel):
    identifier: str = Field(min_length=4, max_length=255)
    otp: str = Field(min_length=4, max_length=4, pattern=r"^\d{4}$")
    purpose: str = Field(pattern=r"^(signup|login)$")


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    password: str = Field(min_length=12, max_length=128)


def set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    secure = settings.SESSION_COOKIE_SECURE or settings.APP_ENV.lower() == "production"
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=secure,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        max_age=settings.JWT_EXPIRE_MINUTES * 60,
        path="/",
    )
    response.set_cookie(
        key="rf_refresh",
        value=refresh_token,
        httponly=True,
        secure=secure,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        max_age=settings.JWT_REFRESH_EXPIRE_DAYS * 24 * 60 * 60,
        path="/api/v1/auth",
    )
    response.set_cookie(
        key="rf_csrf",
        value=secrets.token_urlsafe(32),
        httponly=False,
        secure=secure,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        max_age=settings.JWT_REFRESH_EXPIRE_DAYS * 24 * 60 * 60,
        path="/",
    )


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(settings.SESSION_COOKIE_NAME, path="/")
    response.delete_cookie("rf_refresh", path="/api/v1/auth")
    response.delete_cookie("rf_csrf", path="/")


def as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


async def issue_otp(db: AsyncSession, user: User | None, identifier: str, purpose: str) -> str:
    await db.execute(
        delete(OtpChallenge).where(
            OtpChallenge.identifier_hash == hash_token(identifier),
            OtpChallenge.purpose == purpose,
        )
    )
    otp = f"{secrets.randbelow(10000):04d}"
    db.add(OtpChallenge(
        user_id=user.id if user else None,
        identifier_hash=hash_token(identifier),
        otp_hash=hash_token(otp),
        purpose=purpose,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        attempts=0,
    ))
    return otp


async def create_authenticated_session(
    db: AsyncSession,
    user: User,
    request: Request,
    remember_device: bool = False,
) -> tuple[JSONResponse, str, str]:
    family_id = secrets.token_urlsafe(24)
    refresh_token = create_refresh_token()
    refresh_jwt = create_refresh_jwt(user.id, family_id)
    expires = datetime.now(timezone.utc) + timedelta(days=settings.JWT_REFRESH_EXPIRE_DAYS)
    session = UserSession(
        user_id=user.id,
        refresh_token_hash=hash_token(refresh_token),
        session_family_id=family_id,
        device_info=(request.headers.get("user-agent") or "")[:255],
        ip_address=request.client.host if request.client else None,
        expires_at=expires,
    )
    db.add(session)
    user.last_login_at = datetime.now(timezone.utc)
    await db.commit()
    access_token = create_access_token(user.id)
    response = JSONResponse({"user": public_user(user), "access_token": access_token})
    set_auth_cookies(response, access_token, refresh_jwt + "." + refresh_token)
    return response, refresh_jwt + "." + refresh_token, family_id


def public_user(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "phone": user.phone,
        "full_name": user.full_name,
        "location": user.location,
        "age": user.age,
        "education_level": user.education_level,
        "is_verified": user.is_verified,
        "is_guest": user.is_guest,
        "github_connected": bool(user.github_access_token_enc),
        "github_username": user.github_username,
    }


@router.post("/guest")
async def create_guest_session(db: AsyncSession = Depends(get_db)):
    user = User(is_guest=True)
    db.add(user)
    await db.commit()
    await db.refresh(user)
    token = create_access_token(user.id)
    response = JSONResponse({"access_token": token, "user": public_user(user)})
    secure = settings.SESSION_COOKIE_SECURE or settings.APP_ENV.lower() == "production"
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=secure,
        samesite=settings.SESSION_COOKIE_SAMESITE,
        max_age=settings.JWT_EXPIRE_MINUTES * 60,
        path="/",
    )
    return response


def _otp_delivery_configured(email: str | None, phone: str | None) -> bool:
    if phone and not email:
        return all([settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN, settings.TWILIO_FROM_PHONE])
    return all([settings.SMTP_HOST, settings.SMTP_USERNAME, settings.SMTP_PASSWORD, settings.SMTP_FROM_EMAIL])


def _allow_local_password_only(email: str | None, phone: str | None) -> bool:
    return (
        settings.LOCAL_DEV_MODE
        and settings.APP_ENV.lower() != "production"
        and not _otp_delivery_configured(email, phone)
    )


@router.post("/register")
async def register(body: RegisterRequest, request: Request, db: AsyncSession = Depends(get_db)):
    password_error = validate_password(body.password)
    if password_error:
        raise HTTPException(status_code=400, detail=password_error)
    normalized_email = validate_email_address(str(body.email)) if body.email else None
    normalized_phone = normalize_phone(body.phone) if body.phone else None
    if not normalized_email and not normalized_phone:
        raise HTTPException(status_code=422, detail="Provide a valid email address or phone number.")
    if normalized_phone and (len(normalized_phone) < 8 or len(normalized_phone) > 16):
        raise HTTPException(status_code=422, detail="Enter a valid phone number.")
    if normalized_email:
        existing = await db.scalar(select(User).where(User.email == normalized_email))
    else:
        existing = await db.scalar(select(User).where(User.phone == normalized_phone))
    if existing:
        raise HTTPException(status_code=409, detail="An account could not be created with these details.")

    user = User(
        email=normalized_email,
        phone=normalized_phone,
        full_name=body.full_name.strip(),
        location=body.location.strip(),
        age=body.age,
        education_level=body.education_level.strip(),
        password_hash=hash_password(body.password),
        is_verified=False,
        is_active=True,
        is_guest=False,
    )
    db.add(user)
    await db.flush()
    identifier = normalized_email or normalized_phone
    challenge = await issue_otp(db, user, identifier, "signup")
    try:
        if normalized_phone and not normalized_email:
            await send_sms_otp(normalized_phone, challenge)
        else:
            await send_email_otp(normalized_email, challenge)
    except OtpDeliveryError as exc:
        if _allow_local_password_only(normalized_email, normalized_phone):
            user.is_verified = True
            response, _, _ = await create_authenticated_session(db, user, request)
            response.status_code = 201
            return response
        await db.rollback()
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    await db.commit()
    return JSONResponse(
        status_code=201,
        content={
            "status": "otp_required",
            "identifier_mask": mask_identifier(identifier),
            "purpose": "signup",
        },
    )


@router.post("/login")
async def login(body: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    normalized_email = validate_email_address(str(body.email)) if body.email else None
    normalized_phone = normalize_phone(body.phone) if body.phone else None
    if not normalized_email and not normalized_phone:
        raise HTTPException(status_code=422, detail="Enter your email address or phone number.")
    if normalized_email:
        user = await db.scalar(select(User).where(User.email == normalized_email))
    else:
        user = await db.scalar(select(User).where(User.phone == normalized_phone))
    if not user or user.is_guest or not user.password_hash or not verify_password(user.password_hash, body.password):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is inactive.")
    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)
    identifier = normalized_email or normalized_phone
    challenge = await issue_otp(db, user, identifier, "login")
    try:
        if normalized_phone and not normalized_email:
            await send_sms_otp(normalized_phone, challenge)
        else:
            await send_email_otp(normalized_email, challenge)
    except OtpDeliveryError as exc:
        if _allow_local_password_only(normalized_email, normalized_phone):
            response, _, _ = await create_authenticated_session(db, user, request, remember_device=body.remember_device)
            return response
        await db.rollback()
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    await db.commit()
    return {
        "status": "otp_required",
        "identifier_mask": mask_identifier(identifier),
        "purpose": "login",
    }


@router.post("/verify-otp")
async def verify_otp(body: VerifyOtpRequest, request: Request, db: AsyncSession = Depends(get_db)):
    identifier = validate_email_address(body.identifier) if "@" in body.identifier else normalize_phone(body.identifier)
    if not identifier:
        raise HTTPException(status_code=422, detail="Enter a valid email address or phone number.")
    challenge = await db.scalar(
        select(OtpChallenge).where(
            OtpChallenge.identifier_hash == hash_token(identifier),
            OtpChallenge.purpose == body.purpose,
            OtpChallenge.used_at.is_(None),
        )
    )
    if not challenge or as_utc(challenge.expires_at) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="The verification code is invalid or expired.")
    if challenge.attempts >= 5:
        raise HTTPException(status_code=429, detail="Too many incorrect attempts. Request a new code.")
    if challenge.otp_hash != hash_token(body.otp):
        challenge.attempts += 1
        await db.commit()
        raise HTTPException(status_code=400, detail="The verification code is incorrect.")

    challenge.used_at = datetime.now(timezone.utc)
    user = await db.get(User, challenge.user_id) if challenge.user_id else None
    if not user:
        raise HTTPException(status_code=400, detail="The verification code is invalid.")
    if body.purpose == "signup":
        user.is_verified = True
        await db.commit()
        await db.refresh(user)
        response, _, _ = await create_authenticated_session(db, user, request)
        response.status_code = 200
        return response

    if not user.is_active or user.is_guest:
        raise HTTPException(status_code=403, detail="Account is inactive.")
    await db.commit()
    response, _, _ = await create_authenticated_session(db, user, request)
    return response


@router.post("/refresh")
async def refresh(request: Request, db: AsyncSession = Depends(get_db)):
    combined = request.cookies.get("rf_refresh")
    if not combined or "." not in combined:
        raise HTTPException(status_code=401, detail="Session expired.")
    refresh_jwt, raw_refresh = combined.rsplit(".", 1)
    payload = decode_refresh_token(refresh_jwt)
    if not payload:
        raise HTTPException(status_code=401, detail="Session expired.")
    family_id = payload.get("family")
    session = await db.scalar(
        select(UserSession).where(UserSession.refresh_token_hash == hash_token(raw_refresh))
    )
    if not session or session.session_family_id != family_id or session.revoked_at:
        if family_id:
            await db.execute(
                UserSession.__table__.update()
                .where(UserSession.session_family_id == family_id, UserSession.revoked_at.is_(None))
                .values(revoked_at=datetime.now(timezone.utc))
            )
            await db.commit()
        raise HTTPException(status_code=401, detail="Session reuse detected.")
    if as_utc(session.expires_at) <= datetime.now(timezone.utc):
        session.revoked_at = datetime.now(timezone.utc)
        await db.commit()
        raise HTTPException(status_code=401, detail="Session expired.")

    user = await db.get(User, payload["sub"])
    if not user or not user.is_active or user.is_guest:
        raise HTTPException(status_code=401, detail="Authentication required.")
    new_raw = create_refresh_token()
    new_jwt = create_refresh_jwt(user.id, family_id)
    session.refresh_token_hash = hash_token(new_raw)
    session.last_used_at = datetime.now(timezone.utc)
    session.expires_at = datetime.now(timezone.utc) + timedelta(days=settings.JWT_REFRESH_EXPIRE_DAYS)
    await db.commit()
    access_token = create_access_token(user.id)
    response = JSONResponse({"access_token": access_token, "user": public_user(user)})
    set_auth_cookies(response, access_token, new_jwt + "." + new_raw)
    return response


@router.post("/logout")
async def logout(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    combined = request.cookies.get("rf_refresh")
    if combined:
        refresh_jwt, raw_refresh = combined.rsplit(".", 1) if "." in combined else ("", "")
        if raw_refresh:
            session = await db.scalar(select(UserSession).where(UserSession.refresh_token_hash == hash_token(raw_refresh)))
            if session:
                session.revoked_at = datetime.now(timezone.utc)
                await db.commit()
    clear_auth_cookies(response)
    return {"status": "logged_out"}


@router.get("/me")
async def me(user: User = Depends(get_current_user)):
    return public_user(user)


@router.post("/verify-email")
async def verify_email(body: VerifyEmailRequest, db: AsyncSession = Depends(get_db)):
    record = await db.scalar(select(EmailVerificationToken).where(
        EmailVerificationToken.token_hash == hash_token(body.token),
        EmailVerificationToken.used_at.is_(None),
    ))
    if not record or as_utc(record.expires_at) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Verification link is invalid or expired.")
    user = await db.get(User, record.user_id)
    if not user:
        raise HTTPException(status_code=400, detail="Verification link is invalid or expired.")
    user.is_verified = True
    record.used_at = datetime.now(timezone.utc)
    await db.commit()
    return {"status": "verified"}


@router.post("/resend-verification")
async def resend_verification(body: ForgotPasswordRequest, db: AsyncSession = Depends(get_db)):
    user = await db.scalar(select(User).where(User.email == str(body.email).strip().lower()))
    if user and not user.is_verified:
        raw_token = secrets.token_urlsafe(32)
        db.add(EmailVerificationToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
        ))
        await db.commit()
    return {"status": "If the account exists, a verification link will be sent."}


@router.post("/forgot-password")
async def forgot_password(body: ForgotPasswordRequest, db: AsyncSession = Depends(get_db)):
    user = await db.scalar(select(User).where(User.email == str(body.email).strip().lower()))
    if user and not user.is_guest:
        raw_token = secrets.token_urlsafe(32)
        db.add(PasswordResetToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
        ))
        await db.commit()
    return {"status": "If the account exists, password reset instructions will be sent."}


@router.post("/reset-password")
async def reset_password(body: ResetPasswordRequest, db: AsyncSession = Depends(get_db)):
    password_error = validate_password(body.password)
    if password_error:
        raise HTTPException(status_code=400, detail=password_error)
    record = await db.scalar(select(PasswordResetToken).where(
        PasswordResetToken.token_hash == hash_token(body.token),
        PasswordResetToken.used_at.is_(None),
    ))
    if not record or as_utc(record.expires_at) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Reset link is invalid or expired.")
    user = await db.get(User, record.user_id)
    if not user:
        raise HTTPException(status_code=400, detail="Reset link is invalid or expired.")
    user.password_hash = hash_password(body.password)
    record.used_at = datetime.now(timezone.utc)
    await db.execute(
        UserSession.__table__.update()
        .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    await db.commit()
    return {"status": "Password reset successfully."}


@router.get("/sessions")
async def list_sessions(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.scalars(select(UserSession).where(
        UserSession.user_id == user.id,
        UserSession.revoked_at.is_(None),
        UserSession.expires_at > datetime.now(timezone.utc),
    ))).all()
    return {"sessions": [{
        "id": row.id,
        "device_info": row.device_info,
        "created_at": row.created_at.isoformat(),
        "last_used_at": row.last_used_at.isoformat(),
        "expires_at": row.expires_at.isoformat(),
    } for row in rows]}


@router.delete("/sessions/{session_id}")
async def revoke_session(session_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    row = await db.get(UserSession, session_id)
    if not row or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="Session not found.")
    row.revoked_at = datetime.now(timezone.utc)
    await db.commit()
    return {"status": "revoked"}


@router.post("/logout-all")
async def logout_all(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db), response: Response = None):
    await db.execute(
        UserSession.__table__.update()
        .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    await db.commit()
    clear_auth_cookies(response)
    return {"status": "logged_out_all"}


@router.delete("/account")
async def delete_account(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db), response: Response = None):
    await db.delete(user)
    await db.commit()
    clear_auth_cookies(response)
    return {"status": "account_deleted"}


@router.get("/github/login")
async def github_oauth_login():
    if not settings.GITHUB_CLIENT_ID:
        raise HTTPException(status_code=400, detail="GitHub OAuth is not configured.")
    state = create_oauth_state()
    params = urlencode({
        "client_id": settings.GITHUB_CLIENT_ID,
        "redirect_uri": settings.GITHUB_REDIRECT_URI,
        "scope": "read:user repo",
        "state": state,
    })
    response = JSONResponse({"authorize_url": f"https://github.com/login/oauth/authorize?{params}"})
    response.set_cookie("github_oauth_state", state, httponly=True,
                         secure=settings.SESSION_COOKIE_SECURE or settings.APP_ENV.lower() == "production",
                         samesite=settings.SESSION_COOKIE_SAMESITE, max_age=600,
                         path="/api/v1/auth/github/callback")
    return response


@router.get("/github/callback")
async def github_oauth_callback(code: str, state: str, request: Request, db: AsyncSession = Depends(get_db)):
    stored_state = request.cookies.get("github_oauth_state")
    if not stored_state or state != stored_state or not decode_oauth_state(state):
        raise HTTPException(status_code=400, detail="Invalid or expired OAuth state.")
    access_token = request.cookies.get(settings.SESSION_COOKIE_NAME)
    payload = decode_access_token(access_token) if access_token else None
    if not payload:
        raise HTTPException(status_code=401, detail="Sign in before connecting GitHub.")
    current_user = await db.get(User, payload["sub"])
    if not current_user or current_user.is_guest or not current_user.is_active:
        raise HTTPException(status_code=401, detail="Sign in before connecting GitHub.")
    if not settings.GITHUB_CLIENT_ID or not settings.GITHUB_CLIENT_SECRET:
        raise HTTPException(status_code=400, detail="GitHub OAuth is not configured.")
    async with httpx.AsyncClient(timeout=15.0) as client:
        token_resp = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            data={"client_id": settings.GITHUB_CLIENT_ID, "client_secret": settings.GITHUB_CLIENT_SECRET,
                  "code": code, "redirect_uri": settings.GITHUB_REDIRECT_URI},
        )
        gh_access_token = token_resp.json().get("access_token")
        if not gh_access_token:
            raise HTTPException(status_code=400, detail="Failed to obtain GitHub access token.")
        user_resp = await client.get(
            "https://api.github.com/user",
            headers={"Authorization": f"Bearer {gh_access_token}", "Accept": "application/vnd.github+json"},
        )
        gh_user = user_resp.json()

    gh_id = str(gh_user["id"])
    gh_username = gh_user["login"]
    user = await db.scalar(select(User).where(User.github_id == gh_id))
    if user and user.id != current_user.id:
        raise HTTPException(status_code=409, detail="This GitHub account is already linked to another user.")
    user = current_user
    user.github_username = gh_username
    user.github_access_token_enc = encrypt_secret(gh_access_token)
    await db.commit()
    token = create_access_token(user.id)
    response = RedirectResponse(url=f"{settings.FRONTEND_URL}/?github_connected=true")
    secure = settings.SESSION_COOKIE_SECURE or settings.APP_ENV.lower() == "production"
    response.set_cookie(settings.SESSION_COOKIE_NAME, token, httponly=True, secure=secure,
                        samesite=settings.SESSION_COOKIE_SAMESITE, max_age=settings.JWT_EXPIRE_MINUTES * 60, path="/")
    response.delete_cookie("github_oauth_state", path="/api/v1/auth/github/callback")
    return response
