from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.db import get_db
from app.core.security import decrypt_secret
from app.models.database import GitHubRepoCache, User
from app.services.github_service import GitHubServiceError, fetch_github_repos, validate_github_user

router = APIRouter(prefix="/github", tags=["github"])


@router.get("/validate")
async def validate_github_profile(
    username: str = Query(..., min_length=1, max_length=60),
):
    """Check whether a GitHub username exists before running resume analysis."""
    try:
        info = await validate_github_user(username)
        return info
    except GitHubServiceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


class GitHubSyncRequest(BaseModel):
    username: str = ""


@router.post("/sync")
async def sync_github_repos(
    body: GitHubSyncRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Fetch and cache repositories using GitHub OAuth token or public username."""
    username = body.username.strip() or user.github_username or ""
    token = decrypt_secret(user.github_access_token_enc or "")

    if not token and not username:
        raise HTTPException(
            status_code=400,
            detail="Provide a GitHub username or connect your GitHub account via OAuth.",
        )

    if username and not user.github_username:
        user.github_username = username

    try:
        repos = await fetch_github_repos(
            username=username,
            access_token=token,
            cache_scope=user.id,
        )
    except GitHubServiceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    # Refresh cache table for this user
    await db.execute(delete(GitHubRepoCache).where(GitHubRepoCache.user_id == user.id))
    for r in repos:
        db.add(
            GitHubRepoCache(
                user_id=user.id,
                github_username=username or "oauth",
                repo_full_name=r["repo_full_name"],
                name=r["name"],
                html_url=r["html_url"],
                description=r["description"],
                primary_language=r["primary_language"],
                languages_json=r["languages"],
                topics_json=r["topics"],
                detected_stack_json=r["detected_stack"],
                readme_excerpt=r["readme_excerpt"],
                stars=r["stars"],
                is_private=r["is_private"],
            )
        )
    await db.commit()

    return {"count": len(repos), "repos": repos}


@router.get("/repos")
async def list_cached_repos(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.scalars(select(GitHubRepoCache).where(GitHubRepoCache.user_id == user.id))).all()
    return {
        "repos": [
            {
                "repo_full_name": r.repo_full_name,
                "name": r.name,
                "html_url": r.html_url,
                "description": r.description,
                "primary_language": r.primary_language,
                "detected_stack": r.detected_stack_json,
                "stars": r.stars,
                "is_private": r.is_private,
            }
            for r in rows
        ]
    }
