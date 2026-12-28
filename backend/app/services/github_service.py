import asyncio
import base64
import hashlib
import json
import re
from typing import Any

import httpx

from app.core.redis import cache_get_json, cache_set_json
from app.schemas.resume import GitHubRepoMatch

GITHUB_API_BASE = "https://api.github.com"


class GitHubServiceError(RuntimeError):
    """Raised when GitHub API returns an unrecoverable error."""


async def validate_github_user(username: str) -> dict[str, Any]:
    """Verify a GitHub profile actually exists before starting any analysis job."""
    clean = username.strip().lstrip("@")
    if not clean:
        raise GitHubServiceError("GitHub username cannot be empty.")
    if not re.match(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$", clean):
        raise GitHubServiceError(f"'{username}' is not a valid GitHub username format.")

    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "ResumeForge-AI",
    }
    async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
        resp = await client.get(f"{GITHUB_API_BASE}/users/{clean}", headers=headers)
        if resp.status_code == 200:
            data = resp.json()
            return {
                "exists": True,
                "username": data.get("login", clean),
                "public_repos": data.get("public_repos", 0),
                "avatar_url": data.get("avatar_url", ""),
            }
        if resp.status_code == 404:
            raise GitHubServiceError(f"GitHub profile '{clean}' was not found. Please check the username.")

        # If REST API is rate-limited (403), verify directly via github.com profile page
        web_resp = await client.head(f"https://github.com/{clean}", headers={"User-Agent": "ResumeForge-AI"})
        if web_resp.status_code == 404:
            raise GitHubServiceError(f"GitHub profile '{clean}' was not found. Please check the username.")
        if web_resp.status_code == 200:
            return {"exists": True, "username": clean, "public_repos": None, "avatar_url": ""}
        raise GitHubServiceError(f"Could not verify GitHub profile '{clean}' right now (HTTP {web_resp.status_code}).")


NOISE_PACKAGES = {"name", "version", "description", "main", "scripts", "license", "author", "private", "type"}


def _parse_manifest_stack(filename: str, content: str) -> list[str]:
    stack: list[str] = []
    if filename == "package.json":
        try:
            data = json.loads(content)
            deps = {
                **data.get("dependencies", {}),
                **data.get("devDependencies", {}),
            }
            for dep in list(deps.keys())[:25]:
                clean = dep.lstrip("@").split("/")[-1]
                if clean.lower() not in NOISE_PACKAGES:
                    stack.append(clean)
        except json.JSONDecodeError:
            pass
    elif filename in {"requirements.txt", "pyproject.toml"}:
        for line in content.splitlines()[:40]:
            line = line.strip()
            if not line or line.startswith("#") or line.startswith("["):
                continue
            pkg = re.split(r"[=<>!~\[;:]", line)[0].strip().strip('"').strip("'")
            if pkg and len(pkg) < 40 and pkg.lower() not in NOISE_PACKAGES and " " not in pkg:
                stack.append(pkg)
    elif filename == "go.mod":
        for line in content.splitlines():
            if line.strip().startswith("github.com/"):
                parts = line.strip().split(" ")[0].split("/")
                if parts:
                    stack.append(parts[-1])
    return stack


async def _fetch_raw_file(
    client: httpx.AsyncClient,
    full_name: str,
    branch: str,
    path: str,
    access_token: str = "",
) -> str:
    """Fetch public repo files via raw.githubusercontent.com (does NOT consume GitHub REST API rate limit)."""
    if access_token:
        headers = {
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {access_token}",
            "User-Agent": "ResumeForge-AI",
        }
        resp = await client.get(f"{GITHUB_API_BASE}/repos/{full_name}/contents/{path}", headers=headers)
        if resp.status_code != 200:
            return ""
        data = resp.json()
        if isinstance(data, dict) and data.get("encoding") == "base64" and data.get("content"):
            try:
                return base64.b64decode(data["content"]).decode("utf-8", errors="replace")
            except Exception:
                return ""
        return ""

    resp = await client.get(
        f"https://raw.githubusercontent.com/{full_name}/{branch}/{path}",
        headers={"User-Agent": "ResumeForge-AI"},
    )
    if resp.status_code == 200:
        return resp.text
    return ""


async def _enrich_repo(
    client: httpx.AsyncClient,
    repo: dict[str, Any],
    access_token: str,
) -> dict[str, Any]:
    full_name = repo["full_name"]
    branch = repo.get("default_branch") or "main"

    readme, pkg_json, req_txt, pyproject, dockerfile, docker_compose, ci_workflow, test_file = await asyncio.gather(
        _fetch_raw_file(client, full_name, branch, "README.md", access_token),
        _fetch_raw_file(client, full_name, branch, "package.json", access_token),
        _fetch_raw_file(client, full_name, branch, "requirements.txt", access_token),
        _fetch_raw_file(client, full_name, branch, "pyproject.toml", access_token),
        _fetch_raw_file(client, full_name, branch, "Dockerfile", access_token),
        _fetch_raw_file(client, full_name, branch, "docker-compose.yml", access_token),
        _fetch_raw_file(client, full_name, branch, ".github/workflows/ci.yml", access_token),
        _fetch_raw_file(client, full_name, branch, "tests/test_core_flow.py", access_token),
    )

    primary_lang = repo.get("language") or ""
    languages: dict[str, int] = {primary_lang: 1} if primary_lang else {}
    detected_stack: list[str] = ([primary_lang] if primary_lang else []) + list(repo.get("topics") or [])

    if pkg_json:
        detected_stack.extend(_parse_manifest_stack("package.json", pkg_json))
    if req_txt:
        detected_stack.extend(_parse_manifest_stack("requirements.txt", req_txt))
    if pyproject:
        detected_stack.extend(_parse_manifest_stack("pyproject.toml", pyproject))

    # Deduplicate preserving order
    dedup_stack: list[str] = []
    seen: set[str] = set()
    for item in detected_stack:
        low = item.lower().strip()
        if low and low not in seen:
            seen.add(low)
            dedup_stack.append(item.strip())

    documentation_evidence = ["README present"] if readme.strip() else []
    testing_evidence = ["Test file present"] if test_file.strip() or "pytest" in req_txt.lower() or "jest" in pkg_json.lower() else []
    deployment_evidence = ["Dockerfile present"] if dockerfile.strip() else []
    if docker_compose.strip():
        deployment_evidence.append("Docker Compose present")
    cicd_evidence = ["GitHub Actions workflow present"] if ci_workflow.strip() else []
    architectural_observations: list[str] = []
    if pkg_json:
        architectural_observations.append("JavaScript/TypeScript manifest detected")
    if req_txt or pyproject:
        architectural_observations.append("Python dependency manifest detected")
    if readme and len(readme) > 1500:
        architectural_observations.append("Detailed README documentation")

    return {
        "repo_full_name": full_name,
        "name": repo["name"],
        "html_url": repo["html_url"],
        "description": repo.get("description") or "",
        "primary_language": primary_lang,
        "languages": languages,
        "topics": repo.get("topics") or [],
        "detected_stack": dedup_stack[:20],
        "readme_excerpt": readme[:2500],
        "documentation_evidence": documentation_evidence,
        "testing_evidence": testing_evidence,
        "deployment_evidence": deployment_evidence,
        "cicd_evidence": cicd_evidence,
        "architectural_observations": architectural_observations,
        "stars": repo.get("stargazers_count", 0),
        "is_private": bool(repo.get("private", False)),
    }


async def fetch_github_repos(
    username: str = "",
    access_token: str = "",
    max_repos: int = 30,
    cache_scope: str = "",
) -> list[dict[str, Any]]:
    """Fetch user's non-fork repositories using only 1 GitHub API call + raw file CDN."""
    identity_scope = hashlib.sha256(
        (f"{cache_scope}:{username.lower()}" if cache_scope else f"public:{username.lower()}").encode("utf-8")
    ).hexdigest()[:20]
    cache_key = f"gh_repos_v4:{identity_scope}:{'private' if access_token else 'public'}"
    cached = await cache_get_json(cache_key)
    if cached is not None:
        return cached

    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "ResumeForge-AI",
    }
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"

    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
        if access_token:
            url = f"{GITHUB_API_BASE}/user/repos?sort=updated&per_page={max_repos}&affiliation=owner,collaborator"
        elif username:
            url = f"{GITHUB_API_BASE}/users/{username}/repos?sort=updated&per_page={max_repos}&type=owner"
        else:
            return []

        resp = await client.get(url, headers=headers)
        if resp.status_code == 404:
            raise GitHubServiceError(f"GitHub user '{username}' was not found.")
        if resp.status_code == 403:
            raise GitHubServiceError("GitHub API rate limit reached. Connect GitHub OAuth or try again shortly.")
        if resp.status_code >= 400:
            raise GitHubServiceError(f"GitHub API error ({resp.status_code}): {resp.text[:200]}")

        repos_raw = [r for r in resp.json() if not r.get("fork")]
        # Enrich repos in parallel using raw.githubusercontent.com (zero REST quota cost!)
        results = list(await asyncio.gather(*(_enrich_repo(client, r, access_token) for r in repos_raw)))

    await cache_set_json(cache_key, results, ttl_seconds=1800)
    return results


def _word_match(term: str, text_lower: str) -> bool:
    """Match a keyword/phrase on word boundaries so 'ai' never matches 'main' or 'rag' matches 'storage'."""
    t = term.strip().lower()
    if not t:
        return False
    escaped = re.escape(t)
    return bool(re.search(rf"(?<![a-z0-9]){escaped}(?![a-z0-9])", text_lower))


def rank_repos_for_jd(
    repos: list[dict[str, Any]],
    job_description: str,
    jd_keywords: list[str] | None = None,
    target_role: str = "",
) -> list[GitHubRepoMatch]:
    """Deterministically rank GitHub repos by true relevance to the target role and Job Description."""
    role_lower = (target_role or "").strip().lower()
    jd_lower = f"{role_lower} {job_description.lower()}".strip()
    keywords = jd_keywords or []

    role_stop = {
        "engineer", "developer", "intern", "internship", "senior", "junior",
        "lead", "staff", "principal", "associate", "entry", "level", "role",
        "specialist", "analyst", "software", "the", "and", "for", "with",
    }
    role_terms = [
        t for t in re.findall(r"[a-z0-9.+#-]{2,}", role_lower) if t not in role_stop
    ]

    # Exclude generic ubiquitous tools from dominating project relevance scores
    generic_kw = {"git", "github", "vs code", "linux", "html", "css", "oop"}

    # Meaningful domain/tech phrases from JD (excluding ultra-generic words like "learning" alone)
    domain_phrases = [
        "generative ai", "genai", "gen ai", "llm", "llms", "large language model",
        "rag", "retrieval augmented", "langchain", "langgraph", "react agent", "agent", "agents",
        "chatbot", "chatbots", "conversational ai", "ollama", "openai", "gemini", "huggingface",
        "prompt engineering", "vector database", "embeddings", "fine-tuning", "fine tuning",
        "deep learning", "neural network", "neural networks", "machine learning", "nlp",
        "natural language processing", "computer vision", "image processing", "scikit-learn",
        "tensorflow", "pytorch", "fastapi", "streamlit", "django", "flask", "next.js",
        "docker", "kubernetes", "redis", "postgresql", "mongodb", "n8n", "automation",
        "classification", "regression", "prediction", "cloud ai", "ai pipeline", "tf-idf",
    ]
    # Single word strong signals (matched ONLY on strict word boundaries!)
    strong_single_words = ["ai", "ml", "rag", "llm", "nlp", "genai", "chatbot", "agent", "langchain", "ollama", "openai", "gemini", "docker", "redis", "fastapi", "streamlit", "django"]

    # Practice / non-project repos that should be heavily penalized unless JD literally asks for DSA/portfolio
    practice_markers = (
        "dsa", "leetcode", "striver", "sheet", "practice", "tasks", "problems",
        "beginner", "exercises", "notes", "tutorial", "roadmap",
    )
    portfolio_markers = ("portfolio", "resume")

    stop_words = {
        "with", "that", "this", "from", "have", "will", "your", "team", "work",
        "role", "years", "year", "experience", "required", "skills", "good",
        "must", "project", "using", "able", "part", "could", "also", "such",
        "git", "github", "html", "css",
    }
    jd_tokens = {
        t for t in re.findall(r"[a-z0-9.+#-]{3,}", jd_lower) if t not in stop_words
    }

    ranked: list[GitHubRepoMatch] = []
    for repo in repos:
        stack = repo.get("detected_stack", [])
        name_lower = repo.get("name", "").lower()
        name_clean = re.sub(r"[-_]", " ", name_lower)
        desc_lower = repo.get("description", "").lower()
        topics_lower = " ".join(repo.get("topics") or []).lower()
        # Exclude raw html_url from repo_blob so "github.com" never triggers "git" or "hub"!
        repo_blob = " ".join(
            [
                name_clean,
                desc_lower,
                topics_lower,
                repo.get("primary_language", "").lower(),
                " ".join(s.lower() for s in stack),
                repo.get("readme_excerpt", "").lower(),
            ]
        )
        name_and_desc = f"{name_clean} {desc_lower} {topics_lower}"

        matched_kw: list[str] = []
        specific_kw_hits = 0
        for kw in keywords:
            if kw.lower() in generic_kw:
                continue
            if _word_match(kw, repo_blob):
                matched_kw.append(kw)
                # Extra weight if keyword is literally in repo name/description/topics
                if _word_match(kw, name_and_desc):
                    specific_kw_hits += 1

        # Strong domain matches on strict word boundaries
        domain_hits: list[str] = []
        for phrase in domain_phrases:
            if _word_match(phrase, jd_lower) and _word_match(phrase, repo_blob):
                domain_hits.append(phrase)
        for sw in strong_single_words:
            if _word_match(sw, jd_lower) and _word_match(sw, name_and_desc) and sw not in domain_hits:
                domain_hits.append(sw)

        # Stack hits (ignoring ubiquitous generic ones)
        stack_hits = [
            s for s in stack
            if s.lower() not in generic_kw and (_word_match(s, jd_lower) or s.lower() in jd_tokens)
        ]

        # Role-title term hits (boost projects aligned with the target role name)
        role_hits = [rt for rt in role_terms if _word_match(rt, name_and_desc) or _word_match(rt, repo_blob)]

        # Weight heavily toward role + domain + name/description + specific stack hits (not just "uses Python"!)
        raw_score = (
            len(matched_kw) * 14
            + specific_kw_hits * 14
            + len(domain_hits) * 14
            + len(role_hits) * 16
            + len(stack_hits) * 8
            + (6 if repo.get("readme_excerpt") else 0)
            + min(8, repo.get("stars", 0))
        )

        # Strongly down-rank DSA / practice / task repos (always, unless JD asks for DSA/algorithms)
        is_practice = any(_word_match(m, name_clean) for m in practice_markers)
        if is_practice and not _word_match("dsa", jd_lower) and not _word_match("leetcode", jd_lower):
            raw_score = int(raw_score * 0.2)

        # Slightly down-rank personal portfolio websites when real engineering projects are sought
        is_portfolio = any(_word_match(m, name_clean) for m in portfolio_markers)
        if is_portfolio and not _word_match("portfolio", jd_lower):
            raw_score = int(raw_score * 0.45)

        score = max(0, min(100, raw_score))

        reason_parts = []
        if role_hits:
            reason_parts.append(f"Role match: {', '.join(role_hits[:4])}")
        if matched_kw:
            reason_parts.append(f"Keywords: {', '.join(matched_kw[:5])}")
        if domain_hits:
            reason_parts.append(f"Domain: {', '.join(domain_hits[:5])}")
        if stack_hits:
            reason_parts.append(f"Stack: {', '.join(stack_hits[:5])}")
        if is_practice:
            reason_parts.append("Practice/DSA repo (deprioritized for this JD)")
        elif not reason_parts:
            reason_parts.append("General project from your GitHub profile.")

        ranked.append(
            GitHubRepoMatch(
                repo_full_name=repo["repo_full_name"],
                name=repo["name"],
                html_url=repo["html_url"],
                description=repo.get("description", ""),
                primary_language=repo.get("primary_language", ""),
                detected_stack=stack,
                readme_excerpt=repo.get("readme_excerpt", "")[:800],
                stars=repo.get("stars", 0),
                relevance_score=score,
                matched_jd_keywords=list(dict.fromkeys(matched_kw + domain_hits[:4] + stack_hits[:4]))[:8],
                relevance_reason="; ".join(reason_parts),
                documentation_evidence=repo.get("documentation_evidence", []),
                testing_evidence=repo.get("testing_evidence", []),
                deployment_evidence=repo.get("deployment_evidence", []),
                cicd_evidence=repo.get("cicd_evidence", []),
                architectural_observations=repo.get("architectural_observations", []),
            )
        )

    ranked.sort(key=lambda r: r.relevance_score, reverse=True)
    return ranked
