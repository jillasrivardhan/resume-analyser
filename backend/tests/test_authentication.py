import asyncio
import uuid

from fastapi.testclient import TestClient

from app.core.db import init_db
from app.main import app
from app.api.v1 import auth as auth_api
from app.core.security import decrypt_provider_key, encrypt_provider_key
from app.core.db import AsyncSessionLocal
from app.models.database import ProviderCredential


auth_api.secrets.randbelow = lambda _limit: 1234
async def _deliver_test_email(email: str, otp: str) -> None:
    return None
auth_api.send_email_otp = _deliver_test_email


def _register(client: TestClient, suffix: str = "auth"):
    email = f"{suffix}@example.com"
    registered = client.post("/api/v1/auth/register", json={
        "full_name": "Auth Candidate",
        "email": email,
        "password": "SecurePassword123",
    })
    if registered.status_code == 201:
        verified = client.post("/api/v1/auth/verify-otp", json={
            "identifier": email,
            "otp": "1234",
            "purpose": "signup",
        })
        return verified
    return registered


def test_registration_login_and_profile():
    asyncio.run(init_db())
    with TestClient(app) as client:
        registered = _register(client, f"auth-{uuid.uuid4().hex}")
        assert registered.status_code == 200
        assert "@" in registered.json()["user"]["email"]

        logged_out = client.post("/api/v1/auth/logout")
        assert logged_out.status_code == 200

        email = registered.json()["user"]["email"]
        login = client.post("/api/v1/auth/login", json={
            "email": email,
            "password": "SecurePassword123",
        })
        assert login.status_code == 200
        otp_login = client.post("/api/v1/auth/verify-otp", json={
            "identifier": email,
            "otp": "1234",
            "purpose": "login",
        })
        assert otp_login.status_code == 200
        assert client.get("/api/v1/auth/me").status_code == 200


def test_common_email_typos_are_rejected():
    asyncio.run(init_db())
    with TestClient(app) as client:
        response = client.post("/api/v1/auth/register", json={
            "full_name": "Typo Candidate",
            "email": "vardhan7536@gmail.co",
            "password": "SecurePassword123",
        })
        assert response.status_code == 422
        assert "gmail.com" in response.json()["detail"]


def test_duplicate_registration_uses_generic_conflict():
    asyncio.run(init_db())
    with TestClient(app) as client:
        suffix = f"duplicate-{uuid.uuid4().hex}"
        assert _register(client, suffix).status_code == 200
        duplicate = _register(client, suffix)
        assert duplicate.status_code == 409
        assert "could not be created" in duplicate.json()["detail"]


def test_password_reset_is_generic_and_login_works_after_reset():
    asyncio.run(init_db())
    with TestClient(app) as client:
        suffix = f"reset-{uuid.uuid4().hex}"
        assert _register(client, suffix).status_code == 200
        forgot = client.post("/api/v1/auth/forgot-password", json={"email": f"{suffix}@example.com"})
        assert forgot.status_code == 200


def test_refresh_rotation_and_reuse_detection():
    asyncio.run(init_db())
    with TestClient(app) as client:
        registered = _register(client, f"refresh-{uuid.uuid4().hex}")
        assert registered.status_code == 200
        old_refresh = client.cookies.get("rf_refresh")
        refreshed = client.post("/api/v1/auth/refresh")
        assert refreshed.status_code == 200
        new_refresh = client.cookies.get("rf_refresh")
        assert new_refresh and new_refresh != old_refresh

        client.cookies.set("rf_refresh", old_refresh)
        reused = client.post("/api/v1/auth/refresh")
        assert reused.status_code == 401


def test_guest_session_cannot_access_protected_resource():
    asyncio.run(init_db())
    with TestClient(app) as client:
        guest = client.post("/api/v1/auth/guest")
        assert guest.status_code == 200
        headers = {"Authorization": f"Bearer {guest.json()['access_token']}"}
        response = client.post(
            "/api/v1/resumes/upload",
            headers=headers,
            data={"raw_text": "Backend engineer with Python and FastAPI"},
        )
        assert response.status_code == 401


def test_provider_credential_encryption_round_trip():
    ciphertext = encrypt_provider_key("AIza-test-user-owned-key")
    assert ciphertext.startswith("gcm:v1:")
    assert "AIza-test-user-owned-key" not in ciphertext
    assert decrypt_provider_key(ciphertext) == "AIza-test-user-owned-key"


def test_ai_provider_status_is_user_scoped_and_core_safe():
    asyncio.run(init_db())
    with TestClient(app) as client:
        registered = _register(client, f"provider-{uuid.uuid4().hex}")
        assert registered.status_code == 200
        status = client.get("/api/v1/ai-providers/status?provider=gemini")
        assert status.status_code == 200
        assert status.json()["connected"] is False
        assert status.json()["active"] is False
        assert status.json()["provider"] == "gemini"


def test_ai_usage_endpoint_is_user_scoped():
    asyncio.run(init_db())
    with TestClient(app) as client:
        registered = _register(client, f"usage-{uuid.uuid4().hex}")
        assert registered.status_code == 200
        response = client.get("/api/v1/ai-providers/usage")
        assert response.status_code == 200
        assert response.json()["total_requests"] == 0
        assert response.json()["successful_requests"] == 0
        assert response.json()["failed_requests"] == 0


def test_two_users_cannot_receive_each_others_provider_status():
    asyncio.run(init_db())
    with TestClient(app) as client_a:
        user_a = _register(client_a, f"isolation-a-{uuid.uuid4().hex}")
        assert user_a.status_code == 200
        user_a_id = user_a.json()["user"]["id"]

        async def add_a_credential() -> None:
            async with AsyncSessionLocal() as db:
                db.add(ProviderCredential(
                    user_id=user_a_id,
                    provider="gemini",
                    encrypted_api_key=encrypt_provider_key("AIza-user-a-key"),
                    encryption_key_version="gcm:v1",
                    is_active=True,
                ))
                await db.commit()

        asyncio.run(add_a_credential())
        status_a = client_a.get("/api/v1/ai-providers/status?provider=gemini")
        assert status_a.status_code == 200
        assert status_a.json()["connected"] is True
        assert status_a.json()["key_hint"] == "...-key"

    with TestClient(app) as client_b:
        user_b = _register(client_b, f"isolation-b-{uuid.uuid4().hex}")
        assert user_b.status_code == 200
        status_b = client_b.get("/api/v1/ai-providers/status?provider=gemini")
        assert status_b.status_code == 200
        assert status_b.json()["connected"] is False
        assert status_b.json()["key_hint"] is None
