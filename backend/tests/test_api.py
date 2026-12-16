import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import database
from app.config import settings
from app.main import app
from app.security import hash_password


@pytest.fixture(autouse=True)
def isolated_db(tmp_path):
    db_file = tmp_path / "test_smart_mailer.db"
    settings.database_url = ""
    settings.database_path = str(db_file)
    settings.email_mode = "demo"
    settings.llm_provider = "fallback"
    yield


def _signup_and_headers(client: TestClient, name: str, email: str, password: str = "Secret123!"):
    res = client.post("/api/auth/signup", json={"name": name, "email": email, "password": password})
    assert res.status_code == 200
    data = res.json()
    return {"Authorization": f"Bearer {data['token']}"}, data["user"]


def test_auth_admin_password_reset_and_role_change():
    with TestClient(app) as client:
        # All normal signups default to 'user'
        user_hdrs, regular_user = _signup_and_headers(client, "Alice", "alice@example.com")
        assert regular_user["role"] == "user"

        bob_hdrs, bob_user = _signup_and_headers(client, "Bob", "bob@example.com")
        assert bob_user["role"] == "user"

        # Seed single admin
        database.create_user("Admin", "officialteamhkr@gmail.com", hash_password("hitesh@A24"), role="admin")
        admin_login = client.post(
            "/api/auth/login",
            json={"email": "officialteamhkr@gmail.com", "password": "hitesh@A24"},
        )
        assert admin_login.status_code == 200
        admin_hdrs = {"Authorization": f"Bearer {admin_login.json()['token']}"}

        # User requests password reset
        req_res = client.post(
            "/api/auth/request-reset",
            json={"email": "alice@example.com", "reason": "Forgot my password"},
        )
        assert req_res.status_code == 200
        req_id = req_res.json()["id"]

        # Non-admin cannot access admin endpoints
        assert client.get("/api/admin/reset-requests", headers=user_hdrs).status_code == 403

        # Admin views reset requests and resets Alice's password
        reqs = client.get("/api/admin/reset-requests", headers=admin_hdrs).json()
        assert len(reqs) == 1
        assert reqs[0]["status"] == "pending"

        reset_res = client.post(
            "/api/admin/reset-password",
            headers=admin_hdrs,
            json={"user_id": regular_user["id"], "new_password": "NewPassword99!", "request_id": req_id},
        )
        assert reset_res.status_code == 200

        # Admin can change Bob's role to admin and back to user
        promote_res = client.patch(
            f"/api/admin/users/{bob_user['id']}/role",
            headers=admin_hdrs,
            json={"role": "admin"},
        )
        assert promote_res.status_code == 200
        assert promote_res.json()["role"] == "admin"

        demote_res = client.patch(
            f"/api/admin/users/{bob_user['id']}/role",
            headers=admin_hdrs,
            json={"role": "user"},
        )
        assert demote_res.status_code == 200
        assert demote_res.json()["role"] == "user"

        # Alice can log in with the new password
        login_res = client.post(
            "/api/auth/login",
            json={"email": "alice@example.com", "password": "NewPassword99!"},
        )
        assert login_res.status_code == 200


def test_per_user_settings_dedup_digest_and_chat_draft():
    with TestClient(app) as client:
        hdrs, _ = _signup_and_headers(client, "Bob", "bob@example.com")

        # Auto-seeded 13 demo emails on signup
        emails = client.get("/api/emails", headers=hdrs).json()
        assert len(emails) == 13

        # Re-sync deduplicates
        sync_res = client.post("/api/sync?mode=demo", headers=hdrs).json()
        assert sync_res["inserted"] == 0
        assert sync_res["skipped_duplicates"] == 13

        # Chat search + safe draft on demo emails
        draft_res = client.post(
            "/api/chat",
            headers=hdrs,
            json={"message": "Draft a reply to Dr. Elena Vance"},
        ).json()
        assert draft_res["draft"]["status"] == "draft"

        # Dashboard-configured mail/LLM preferences (secrets stay client-side only, never in DB)
        put_res = client.put(
            "/api/settings",
            headers=hdrs,
            json={
                "mail_provider": "imap_smtp",
                "imap_host": "imap.gmail.com",
                "smtp_host": "smtp.gmail.com",
                "mail_username": "bob@gmail.com",
                "mail_password": "app-password-secret",
                "llm_provider": "ollama",
                "ollama_model": "llama3.2",
            },
        )
        assert put_res.status_code == 200
        s = put_res.json()
        assert s["has_mail_password"] is False
        assert "app-password-secret" not in str(s)
        assert s["llm_provider"] == "ollama"

        # Switching away from demo mode clears seeded demo emails
        assert len(client.get("/api/emails", headers=hdrs).json()) == 0
