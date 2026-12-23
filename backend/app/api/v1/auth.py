from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import create_access_token, encrypt_secret
from app.models.database import User

router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()


@router.post("/guest")
async def create_guest_session(db: AsyncSession = Depends(get_db)):
    """Create an instant session so users can upload resumes and use public GitHub usernames."""
    user = User()
    db.add(user)
    await db.commit()
    await db.refresh(user)
    token = create_access_token(user.id)
    return {"access_token": token, "user_id": user.id, "github_connected": False}


@router.get("/github/login")
async def github_oauth_login():
    if not settings.GITHUB_CLIENT_ID:
        raise HTTPException(
            status_code=400,
            detail="GitHub OAuth is not configured on the server. Use public GitHub username mode instead.",
        )
    params = urlencode(
        {
            "client_id": settings.GITHUB_CLIENT_ID,
            "redirect_uri": settings.GITHUB_REDIRECT_URI,
            "scope": "read:user repo",
        }
    )
    return {"authorize_url": f"https://github.com/login/oauth/authorize?{params}"}


@router.get("/github/callback")
async def github_oauth_callback(code: str, db: AsyncSession = Depends(get_db)):
    if not settings.GITHUB_CLIENT_ID or not settings.GITHUB_CLIENT_SECRET:
        raise HTTPException(status_code=400, detail="GitHub OAuth credentials not configured.")

    async with httpx.AsyncClient(timeout=15.0) as client:
        token_resp = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            data={
                "client_id": settings.GITHUB_CLIENT_ID,
                "client_secret": settings.GITHUB_CLIENT_SECRET,
                "code": code,
                "redirect_uri": settings.GITHUB_REDIRECT_URI,
            },
        )
        token_data = token_resp.json()
        gh_access_token = token_data.get("access_token")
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
    if not user:
        user = User(
            github_id=gh_id,
            github_username=gh_username,
            email=gh_user.get("email"),
        )
        db.add(user)

    user.github_username = gh_username
    user.github_access_token_enc = encrypt_secret(gh_access_token)
    await db.commit()
    await db.refresh(user)

    jwt_token = create_access_token(user.id, {"github_username": gh_username})
    return RedirectResponse(url=f"{settings.FRONTEND_URL}/?token={jwt_token}&github={gh_username}")


@router.get("/me")
async def get_me(user: User = Depends(get_current_user)):
    return {
        "user_id": user.id,
        "github_username": user.github_username,
        "github_connected": bool(user.github_access_token_enc),
    }
