import json
import time
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from app import database
from app.config import settings
from app.connectors import GmailConnector, ImapSmtpConnector, MockEmailConnector
from app.models import (
    AdminResetPasswordBody,
    AdminUpdateRoleBody,
    AuthResponse,
    ChatRequest,
    ChatResponse,
    DraftPreview,
    EmailRecord,
    InboxDigestReport,
    LoginRequest,
    OllamaStatus,
    PasswordResetRequestCreate,
    PasswordResetRequestItem,
    SignupRequest,
    UserPublic,
    UserSettingsPublic,
    UserSettingsUpdate,
)
from app.security import hash_password, verify_password
from app.services.chat_service import run_chat_turn
from app.services.classifier import classify_email
from app.services.digest_service import generate_inbox_digest
from app.services.llm_client import resolve_provider
from app.services.ollama_service import ensure_ollama_running, get_ollama_status

mock_connector = MockEmailConnector()
# Short-lived in-memory only OAuth secret cache (never persisted to DB)
_pending_oauth_secrets: dict[str, tuple[str, str, float]] = {}


def _merge_client_secrets(cfg: dict, header_val: Optional[str]) -> dict:
    """Merge browser-supplied ephemeral secrets into in-memory config for this request only."""
    if not header_val:
        return cfg
    try:
        secrets_obj = json.loads(header_val)
        if not isinstance(secrets_obj, dict):
            return cfg
        merged = dict(cfg)
        for field in ("openai_api_key", "gemini_api_key", "mail_password", "gmail_client_secret"):
            val = secrets_obj.get(field)
            if isinstance(val, str) and val:
                merged[field] = val
        return merged
    except Exception:
        return cfg


def _extract_bearer(authorization: Optional[str]) -> str:
    if not authorization:
        return ""
    if authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return authorization.strip()


def get_current_user(authorization: Optional[str] = Header(default=None)) -> UserPublic:
    token = _extract_bearer(authorization)
    user = database.get_user_by_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")
    return user


def get_optional_user(authorization: Optional[str] = Header(default=None)) -> Optional[UserPublic]:
    token = _extract_bearer(authorization)
    return database.get_user_by_token(token) if token else None


def require_admin(user: UserPublic = Depends(get_current_user)) -> UserPublic:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin privileges required.")
    return user


def _build_gmail_connector(user_id: str, cfg: dict) -> GmailConnector:
    return GmailConnector(
        client_id=cfg.get("gmail_client_id", ""),
        client_secret=cfg.get("gmail_client_secret", ""),
        token_json=cfg.get("gmail_token_json", ""),
        on_token_refresh=lambda tok: database.save_user_gmail_token(user_id, tok),
    )


def _get_user_connector(user_id: str, cfg: dict, mode_override: Optional[str] = None):
    selected = (mode_override or cfg.get("mail_provider") or "demo").lower()
    if selected == "gmail":
        gc = _build_gmail_connector(user_id, cfg)
        if not gc.is_connected():
            raise HTTPException(
                status_code=400,
                detail="Gmail is not connected yet. Add your Gmail Client ID/Secret in Mail Settings and click Authorize Gmail.",
            )
        return gc
    if selected == "imap_smtp":
        ic = ImapSmtpConnector(
            imap_host=cfg.get("imap_host", ""),
            imap_port=cfg.get("imap_port", 993),
            smtp_host=cfg.get("smtp_host", ""),
            smtp_port=cfg.get("smtp_port", 465),
            username=cfg.get("mail_username", ""),
            password=cfg.get("mail_password", ""),
        )
        if not ic.is_connected():
            raise HTTPException(
                status_code=400,
                detail="IMAP/SMTP credentials are incomplete. Configure your mail host, email, and app password in Mail Settings.",
            )
        return ic
    return mock_connector


def sync_inbox_for_user(
    user_id: str,
    mode_override: Optional[str] = None,
    max_results: int = 25,
    client_secrets_header: Optional[str] = None,
) -> dict:
    cfg = _merge_client_secrets(database.get_user_settings_raw(user_id), client_secrets_header)
    connector = _get_user_connector(user_id, cfg, mode_override)
    if connector.source_name() != "demo":
        database.delete_demo_emails_for_user(user_id)
    raw_emails = connector.fetch_emails(max_results=max_results)
    inserted = 0
    skipped = 0

    for raw in raw_emails:
        if database.email_exists_by_message_id(user_id, raw.message_id):
            skipped += 1
            continue
        classification = classify_email(raw, user_cfg=cfg)
        _, is_new = database.upsert_email_with_classification(user_id, raw, classification)
        if is_new:
            inserted += 1
        else:
            skipped += 1

    if inserted > 0 or connector.source_name() != "demo":
        generate_inbox_digest(user_id=user_id, time_window="all", force_refresh=True, user_cfg=cfg)

    total = len(database.list_emails(user_id=user_id))
    return {
        "source": connector.source_name(),
        "fetched": len(raw_emails),
        "inserted": inserted,
        "skipped_duplicates": skipped,
        "total_emails": total,
    }


@asynccontextmanager
async def lifespan(_: FastAPI):
    database.init_db()
    yield


app = FastAPI(
    title="Smaran — AI Email Assistant API",
    version="2.0.0",
    lifespan=lifespan,
)

_cors_origins = [
    origin.strip()
    for origin in (settings.frontend_url or "").split(",")
    if origin.strip()
] + ["http://localhost:5173", "http://127.0.0.1:5173"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(_cors_origins)),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ToggleCompletedBody(BaseModel):
    completed: Optional[bool] = None


class ToggleReadBody(BaseModel):
    is_read: Optional[bool] = None


class DraftCreateBody(BaseModel):
    email_id: Optional[str] = None
    to_email: str
    to_name: str = ""
    subject: str
    body: str


class DraftUpdateBody(BaseModel):
    subject: Optional[str] = None
    body: Optional[str] = None


# ------------------------------------------------------------------------------
# Auth & Admin Routes
# ------------------------------------------------------------------------------

@app.post("/api/auth/signup", response_model=AuthResponse)
def signup(body: SignupRequest):
    if len(body.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")
    if not body.name.strip() or "@" not in body.email:
        raise HTTPException(status_code=400, detail="Valid name and email are required.")
    if database.get_user_row_by_email(body.email):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user = database.create_user(body.name, body.email, hash_password(body.password))
    token = database.create_session(user.id)
    # Seed Demo Inbox immediately so the user's dashboard works out of the box
    sync_inbox_for_user(user.id, mode_override="demo")
    return AuthResponse(token=token, user=user)


@app.post("/api/auth/login", response_model=AuthResponse)
def login(body: LoginRequest):
    row = database.get_user_row_by_email(body.email)
    if not row or not verify_password(body.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    user = database.get_user_by_id(row["id"])
    assert user is not None
    token = database.create_session(user.id)
    return AuthResponse(token=token, user=user)


@app.post("/api/auth/logout")
def logout(authorization: Optional[str] = Header(default=None)):
    token = _extract_bearer(authorization)
    if token:
        database.delete_session(token)
    return {"status": "logged_out"}


@app.get("/api/auth/me", response_model=UserPublic)
def me(user: UserPublic = Depends(get_current_user)):
    return user


@app.post("/api/auth/request-reset", response_model=PasswordResetRequestItem)
def request_password_reset(body: PasswordResetRequestCreate):
    if "@" not in body.email:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    return database.create_password_reset_request(body.email, body.reason)


@app.get("/api/admin/users", response_model=list[UserPublic])
def admin_list_users(_: UserPublic = Depends(require_admin)):
    return database.list_users()


@app.get("/api/admin/reset-requests", response_model=list[PasswordResetRequestItem])
def admin_list_reset_requests(_: UserPublic = Depends(require_admin)):
    return database.list_password_reset_requests()


@app.post("/api/admin/reset-password")
def admin_reset_password(body: AdminResetPasswordBody, admin: UserPublic = Depends(require_admin)):
    if len(body.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters.")
    ok = database.update_user_password(body.user_id, hash_password(body.new_password))
    if not ok:
        raise HTTPException(status_code=404, detail="User not found.")
    if body.request_id:
        database.resolve_password_reset_request(body.request_id, admin.id)
    return {"status": "password_reset", "user_id": body.user_id}


@app.patch("/api/admin/users/{user_id}/role", response_model=UserPublic)
def admin_update_role(
    user_id: str,
    body: AdminUpdateRoleBody,
    admin: UserPublic = Depends(require_admin),
):
    if body.role not in ("admin", "user"):
        raise HTTPException(status_code=400, detail="Role must be 'admin' or 'user'.")
    if user_id == admin.id and body.role != "admin" and database.count_admins() <= 1:
        raise HTTPException(status_code=400, detail="Cannot demote the only remaining admin.")
    updated = database.update_user_role(user_id, body.role)
    if not updated:
        raise HTTPException(status_code=404, detail="User not found.")
    return updated


# ------------------------------------------------------------------------------
# Per-User Settings & Ollama Local Model Controls
# ------------------------------------------------------------------------------

@app.get("/api/settings", response_model=UserSettingsPublic)
def get_settings(user: UserPublic = Depends(get_current_user)):
    return database.get_user_settings_public(user.id)


@app.put("/api/settings", response_model=UserSettingsPublic)
def put_settings(body: UserSettingsUpdate, user: UserPublic = Depends(get_current_user)):
    updated = database.update_user_settings(user.id, body)
    if body.mail_provider and body.mail_provider != "demo":
        database.delete_demo_emails_for_user(user.id)
    return updated


@app.get("/api/ollama/status", response_model=OllamaStatus)
def ollama_status(
    base_url: str = Query(default="http://localhost:11434"),
    _: UserPublic = Depends(get_current_user),
):
    return get_ollama_status(base_url)


@app.post("/api/ollama/start", response_model=OllamaStatus)
def ollama_auto_start(
    base_url: str = Query(default="http://localhost:11434"),
    user: UserPublic = Depends(get_current_user),
):
    status = ensure_ollama_running(base_url)
    if status.running and status.models:
        cfg = database.get_user_settings_raw(user.id)
        chosen = cfg.get("ollama_model")
        if not chosen or chosen not in status.models:
            database.update_user_settings(
                user.id,
                UserSettingsUpdate(llm_provider="ollama", ollama_model=status.models[0]),
            )
    return status


# ------------------------------------------------------------------------------
# Health, Sync, Emails, Digest, Chat & Drafts (User-Scoped)
# ------------------------------------------------------------------------------

@app.get("/api/health")
def health(
    user: Optional[UserPublic] = Depends(get_optional_user),
    x_smaran_client_secrets: Optional[str] = Header(default=None),
):
    if not user:
        return {"status": "ok", "authenticated": False}
    cfg = _merge_client_secrets(database.get_user_settings_raw(user.id), x_smaran_client_secrets)
    emails = database.list_emails(user.id)
    gc = _build_gmail_connector(user.id, cfg)
    return {
        "status": "ok",
        "authenticated": True,
        "mail_provider": cfg.get("mail_provider", "demo"),
        "gmail_configured": gc.is_configured(),
        "gmail_connected": gc.is_connected(),
        "llm_provider": resolve_provider(cfg),
        "ollama_model": cfg.get("ollama_model", ""),
        "email_count": len(emails),
    }


@app.post("/api/sync")
def sync_emails(
    mode: Optional[str] = Query(default=None),
    max_results: int = Query(default=25, ge=1, le=50),
    user: UserPublic = Depends(get_current_user),
    x_smaran_client_secrets: Optional[str] = Header(default=None),
):
    return sync_inbox_for_user(
        user.id,
        mode_override=mode,
        max_results=max_results,
        client_secrets_header=x_smaran_client_secrets,
    )


@app.get("/api/emails", response_model=list[EmailRecord])
def get_emails(
    category: Optional[str] = Query(default=None),
    priority: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    time_window: Optional[str] = Query(default=None),
    sender: Optional[str] = Query(default=None),
    user: UserPublic = Depends(get_current_user),
):
    return database.list_emails(
        user_id=user.id,
        category=category,
        priority=priority,
        search=search,
        time_window=time_window,
        sender=sender,
    )


@app.get("/api/emails/{email_id}", response_model=EmailRecord)
def get_email(email_id: str, user: UserPublic = Depends(get_current_user)):
    record = database.get_email_by_id(user.id, email_id)
    if not record:
        raise HTTPException(status_code=404, detail="Email not found")
    return record


@app.patch("/api/emails/{email_id}/read", response_model=EmailRecord)
def toggle_read(
    email_id: str,
    body: ToggleReadBody = ToggleReadBody(),
    user: UserPublic = Depends(get_current_user),
):
    updated = database.toggle_email_read(user.id, email_id, is_read=body.is_read)
    if not updated:
        raise HTTPException(status_code=404, detail="Email not found")
    return updated


@app.get("/api/action-items")
def get_action_items(user: UserPublic = Depends(get_current_user)):
    return database.list_action_items_with_email(user.id)


@app.patch("/api/action-items/{action_id}")
def toggle_action_item(
    action_id: str,
    body: ToggleCompletedBody = ToggleCompletedBody(),
    user: UserPublic = Depends(get_current_user),
):
    updated = database.toggle_action_item(user.id, action_id, completed=body.completed)
    if not updated:
        raise HTTPException(status_code=404, detail="Action item not found")
    return updated


@app.get("/api/digest", response_model=InboxDigestReport)
def get_digest(
    time_window: str = Query(default="all"),
    refresh: bool = Query(default=False),
    user: UserPublic = Depends(get_current_user),
    x_smaran_client_secrets: Optional[str] = Header(default=None),
):
    cfg = _merge_client_secrets(database.get_user_settings_raw(user.id), x_smaran_client_secrets)
    return generate_inbox_digest(
        user_id=user.id, time_window=time_window, force_refresh=refresh, user_cfg=cfg
    )


@app.post("/api/digest/regenerate", response_model=InboxDigestReport)
def regenerate_digest(
    time_window: str = Query(default="all"),
    user: UserPublic = Depends(get_current_user),
    x_smaran_client_secrets: Optional[str] = Header(default=None),
):
    cfg = _merge_client_secrets(database.get_user_settings_raw(user.id), x_smaran_client_secrets)
    return generate_inbox_digest(
        user_id=user.id, time_window=time_window, force_refresh=True, user_cfg=cfg
    )


@app.post("/api/chat", response_model=ChatResponse)
def chat(
    request: ChatRequest,
    user: UserPublic = Depends(get_current_user),
    x_smaran_client_secrets: Optional[str] = Header(default=None),
):
    if not request.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    cfg = _merge_client_secrets(database.get_user_settings_raw(user.id), x_smaran_client_secrets)
    return run_chat_turn(user.id, request.message, request.history, user_cfg=cfg)


@app.get("/api/drafts", response_model=list[DraftPreview])
def get_drafts(user: UserPublic = Depends(get_current_user)):
    return database.list_drafts(user.id)


@app.post("/api/drafts", response_model=DraftPreview)
def create_draft(body: DraftCreateBody, user: UserPublic = Depends(get_current_user)):
    return database.create_draft(
        user_id=user.id,
        to_email=body.to_email,
        to_name=body.to_name or body.to_email,
        subject=body.subject,
        body=body.body,
        email_id=body.email_id,
    )


@app.patch("/api/drafts/{draft_id}", response_model=DraftPreview)
def update_draft(
    draft_id: str, body: DraftUpdateBody, user: UserPublic = Depends(get_current_user)
):
    updated = database.update_draft(user.id, draft_id, subject=body.subject, body=body.body)
    if not updated:
        raise HTTPException(status_code=404, detail="Draft not found")
    return updated


@app.post("/api/drafts/{draft_id}/confirm-send")
def confirm_send_draft(
    draft_id: str,
    user: UserPublic = Depends(get_current_user),
    x_smaran_client_secrets: Optional[str] = Header(default=None),
):
    draft = database.get_draft_by_id(user.id, draft_id)
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")
    if draft.status == "sent":
        raise HTTPException(status_code=400, detail="Draft has already been sent")
    if draft.status == "discarded":
        raise HTTPException(status_code=400, detail="Cannot send a discarded draft")

    cfg = _merge_client_secrets(database.get_user_settings_raw(user.id), x_smaran_client_secrets)
    connector = _get_user_connector(user.id, cfg)
    send_result = connector.send_email(draft.to_email, draft.subject, draft.body)
    updated = database.update_draft(user.id, draft_id, status="sent")
    return {"draft": updated, "delivery": send_result}


@app.delete("/api/drafts/{draft_id}")
def discard_draft(draft_id: str, user: UserPublic = Depends(get_current_user)):
    updated = database.update_draft(user.id, draft_id, status="discarded")
    if not updated:
        raise HTTPException(status_code=404, detail="Draft not found")
    return {"status": "discarded", "draft": updated}


# ------------------------------------------------------------------------------
# Per-User Gmail OAuth 2.0 (Dashboard-Configured Secrets)
# ------------------------------------------------------------------------------

@app.get("/api/auth/gmail/url")
def gmail_auth_url(
    user: UserPublic = Depends(get_current_user),
    x_smaran_client_secrets: Optional[str] = Header(default=None),
):
    cfg = _merge_client_secrets(database.get_user_settings_raw(user.id), x_smaran_client_secrets)
    gc = _build_gmail_connector(user.id, cfg)
    if not gc.is_configured():
        raise HTTPException(
            status_code=400,
            detail="Add your Gmail Client ID and Client Secret in Mail Settings first.",
        )
    _pending_oauth_secrets[user.id] = (
        cfg.get("gmail_client_id", ""),
        cfg.get("gmail_client_secret", ""),
        time.time() + 300,
    )
    return {"url": gc.get_authorization_url(state=user.id)}


@app.get("/api/auth/gmail/callback")
def gmail_auth_callback(code: str = Query(...), state: str = Query(default="")):
    if not state:
        raise HTTPException(status_code=400, detail="Missing OAuth state.")
    cfg = database.get_user_settings_raw(state)
    pending = _pending_oauth_secrets.pop(state, None)
    if pending and pending[2] > time.time():
        cfg["gmail_client_id"] = pending[0] or cfg.get("gmail_client_id", "")
        cfg["gmail_client_secret"] = pending[1]
    gc = _build_gmail_connector(state, cfg)
    try:
        token_json = gc.exchange_code(code)
        database.save_user_gmail_token(state, token_json)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"OAuth callback failed: {exc}") from exc
    return RedirectResponse(url=f"{settings.frontend_url}?gmail=connected")
