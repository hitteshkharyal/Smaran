import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator, Optional

import psycopg
from psycopg.rows import dict_row

from app.config import settings
from app.models import (
    ActionItem,
    DraftPreview,
    EmailCategory,
    EmailClassification,
    EmailRecord,
    ExtractedAmount,
    ExtractedDeadline,
    InboxDigestReport,
    PasswordResetRequestItem,
    PriorityLevel,
    RawEmail,
    UserPublic,
    UserSettingsPublic,
    UserSettingsUpdate,
)
from app.security import decrypt_secret, encrypt_secret, generate_session_token


def _is_postgres() -> bool:
    url = (settings.database_url or "").strip().lower()
    return url.startswith("postgresql://") or url.startswith("postgres://")


def _db_path() -> str:
    path = Path(settings.database_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    return str(path)


class _CompatConn:
    """Thin wrapper normalizing sqlite3 and psycopg connections (? placeholders + dict-like rows)."""

    def __init__(self, raw_conn: Any, is_pg: bool) -> None:
        self.raw = raw_conn
        self.is_pg = is_pg

    def _sql(self, sql: str) -> str:
        return sql.replace("?", "%s") if self.is_pg else sql

    def execute(self, sql: str, params: tuple | list = ()) -> Any:
        q = self._sql(sql)
        if self.is_pg:
            cur = self.raw.cursor()
            cur.execute(q, tuple(params))
            return cur
        return self.raw.execute(q, params)


@contextmanager
def get_conn() -> Iterator[_CompatConn]:
    if _is_postgres():
        raw = psycopg.connect(settings.database_url, row_factory=dict_row)
        try:
            yield _CompatConn(raw, is_pg=True)
            raw.commit()
        except Exception:
            raw.rollback()
            raise
        finally:
            raw.close()
    else:
        raw = sqlite3.connect(_db_path(), check_same_thread=False)
        raw.row_factory = sqlite3.Row
        raw.execute("PRAGMA foreign_keys = ON")
        try:
            yield _CompatConn(raw, is_pg=False)
            raw.commit()
        except Exception:
            raw.rollback()
            raise
        finally:
            raw.close()


_DDL_STATEMENTS = [
    """
    CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        created_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS user_settings (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        llm_provider TEXT NOT NULL DEFAULT 'fallback',
        ollama_base_url TEXT NOT NULL DEFAULT 'http://localhost:11434',
        ollama_model TEXT NOT NULL DEFAULT 'llama3.2',
        openai_api_key_enc TEXT NOT NULL DEFAULT '',
        openai_model TEXT NOT NULL DEFAULT 'gpt-4o-mini',
        gemini_api_key_enc TEXT NOT NULL DEFAULT '',
        gemini_model TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
        mail_provider TEXT NOT NULL DEFAULT 'demo',
        imap_host TEXT NOT NULL DEFAULT '',
        imap_port INTEGER NOT NULL DEFAULT 993,
        smtp_host TEXT NOT NULL DEFAULT '',
        smtp_port INTEGER NOT NULL DEFAULT 465,
        mail_username TEXT NOT NULL DEFAULT '',
        mail_password_enc TEXT NOT NULL DEFAULT '',
        gmail_client_id TEXT NOT NULL DEFAULT '',
        gmail_client_secret_enc TEXT NOT NULL DEFAULT '',
        gmail_token_enc TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS password_reset_requests (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        email TEXT NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        resolved_at TEXT,
        resolved_by TEXT
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS emails (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message_id TEXT NOT NULL,
        thread_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        snippet TEXT NOT NULL,
        received_at TEXT NOT NULL,
        category TEXT NOT NULL,
        priority TEXT NOT NULL,
        summary TEXT NOT NULL,
        deadlines_json TEXT NOT NULL DEFAULT '[]',
        amounts_json TEXT NOT NULL DEFAULT '[]',
        key_entities_json TEXT NOT NULL DEFAULT '[]',
        is_read INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'demo',
        created_at TEXT NOT NULL,
        UNIQUE(user_id, message_id)
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_emails_user ON emails(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_emails_thread ON emails(user_id, thread_id)",
    "CREATE INDEX IF NOT EXISTS idx_emails_category ON emails(user_id, category)",
    "CREATE INDEX IF NOT EXISTS idx_emails_received ON emails(user_id, received_at)",
    """
    CREATE TABLE IF NOT EXISTS action_items (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email_id TEXT NOT NULL REFERENCES emails(id) ON DELETE CASCADE,
        description TEXT NOT NULL,
        due_date TEXT,
        completed INTEGER NOT NULL DEFAULT 0
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_actions_user ON action_items(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_actions_email ON action_items(email_id)",
    """
    CREATE TABLE IF NOT EXISTS digest_reports (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        time_window TEXT NOT NULL,
        generated_at TEXT NOT NULL,
        report_json TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS drafts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email_id TEXT REFERENCES emails(id) ON DELETE SET NULL,
        to_email TEXT NOT NULL,
        to_name TEXT NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT NOT NULL
    )
    """,
]


def init_db() -> None:
    with get_conn() as conn:
        for stmt in _DDL_STATEMENTS:
            conn.execute(stmt)


# ------------------------------------------------------------------------------
# Users, Sessions & Password Resets
# ------------------------------------------------------------------------------

def _row_to_user(row: Any) -> UserPublic:
    return UserPublic(
        id=row["id"],
        name=row["name"],
        email=row["email"],
        role=row["role"],
        created_at=row["created_at"],
    )


def create_user(name: str, email: str, password_hash: str, role: Optional[str] = None) -> UserPublic:
    now_iso = datetime.now(timezone.utc).isoformat()
    user_id = str(uuid.uuid4())
    normalized_email = email.strip().lower()
    assigned_role = role if role in ("admin", "user") else "user"
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (user_id, name.strip(), normalized_email, password_hash, assigned_role, now_iso),
        )
        conn.execute(
            "INSERT INTO user_settings (user_id, updated_at) VALUES (?, ?)",
            (user_id, now_iso),
        )
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _row_to_user(row)


def get_user_row_by_email(email: str) -> Optional[Any]:
    with get_conn() as conn:
        return conn.execute(
            "SELECT * FROM users WHERE email = ?", (email.strip().lower(),)
        ).fetchone()


def get_user_by_id(user_id: str) -> Optional[UserPublic]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _row_to_user(row) if row else None


def list_users() -> list[UserPublic]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY created_at ASC").fetchall()
        return [_row_to_user(r) for r in rows]


def update_user_password(user_id: str, new_password_hash: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?", (new_password_hash, user_id)
        )
        return cur.rowcount > 0


def update_user_role(user_id: str, role: str) -> Optional[UserPublic]:
    if role not in ("admin", "user"):
        return None
    with get_conn() as conn:
        cur = conn.execute("UPDATE users SET role = ? WHERE id = ?", (role, user_id))
        if cur.rowcount == 0:
            return None
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _row_to_user(row) if row else None


def count_admins() -> int:
    with get_conn() as conn:
        return int(conn.execute("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").fetchone()["c"])


def create_session(user_id: str, days: int = 7) -> str:
    token = generate_session_token()
    now = datetime.now(timezone.utc)
    expires = (now + timedelta(days=days)).isoformat()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
            (token, user_id, expires, now.isoformat()),
        )
    return token


def get_user_by_token(token: str) -> Optional[UserPublic]:
    if not token:
        return None
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT u.*, s.expires_at
            FROM sessions s
            JOIN users u ON s.user_id = u.id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
        if not row:
            return None
        if datetime.fromisoformat(row["expires_at"]) < datetime.now(timezone.utc):
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
            return None
        return _row_to_user(row)


def delete_session(token: str) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))


def create_password_reset_request(email: str, reason: str = "") -> PasswordResetRequestItem:
    normalized = email.strip().lower()
    req_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        user_row = conn.execute("SELECT id FROM users WHERE email = ?", (normalized,)).fetchone()
        uid = user_row["id"] if user_row else None
        conn.execute(
            """
            INSERT INTO password_reset_requests (id, user_id, email, reason, status, created_at)
            VALUES (?, ?, ?, ?, 'pending', ?)
            """,
            (req_id, uid, normalized, reason.strip(), now_iso),
        )
    return PasswordResetRequestItem(
        id=req_id,
        user_id=uid,
        email=normalized,
        reason=reason.strip(),
        status="pending",
        created_at=now_iso,
    )


def list_password_reset_requests() -> list[PasswordResetRequestItem]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM password_reset_requests ORDER BY status ASC, created_at DESC"
        ).fetchall()
        return [
            PasswordResetRequestItem(
                id=r["id"],
                user_id=r["user_id"],
                email=r["email"],
                reason=r["reason"],
                status=r["status"],
                created_at=r["created_at"],
                resolved_at=r["resolved_at"],
                resolved_by=r["resolved_by"],
            )
            for r in rows
        ]


def resolve_password_reset_request(request_id: str, admin_id: str) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE password_reset_requests
            SET status = 'resolved', resolved_at = ?, resolved_by = ?
            WHERE id = ?
            """,
            (now_iso, admin_id, request_id),
        )


# ------------------------------------------------------------------------------
# Per-User Settings (Dashboard-Configured Mail & LLM Secrets)
# ------------------------------------------------------------------------------

def get_user_settings_raw(user_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM user_settings WHERE user_id = ?", (user_id,)).fetchone()
        if not row:
            now_iso = datetime.now(timezone.utc).isoformat()
            conn.execute(
                "INSERT INTO user_settings (user_id, updated_at) VALUES (?, ?)",
                (user_id, now_iso),
            )
            row = conn.execute("SELECT * FROM user_settings WHERE user_id = ?", (user_id,)).fetchone()

        return {
            "user_id": row["user_id"],
            "llm_provider": row["llm_provider"],
            "ollama_base_url": row["ollama_base_url"],
            "ollama_model": row["ollama_model"],
            "openai_api_key": decrypt_secret(row["openai_api_key_enc"]),
            "openai_model": row["openai_model"],
            "gemini_api_key": decrypt_secret(row["gemini_api_key_enc"]),
            "gemini_model": row["gemini_model"],
            "mail_provider": row["mail_provider"],
            "imap_host": row["imap_host"],
            "imap_port": row["imap_port"],
            "smtp_host": row["smtp_host"],
            "smtp_port": row["smtp_port"],
            "mail_username": row["mail_username"],
            "mail_password": decrypt_secret(row["mail_password_enc"]),
            "gmail_client_id": row["gmail_client_id"],
            "gmail_client_secret": decrypt_secret(row["gmail_client_secret_enc"]),
            "gmail_token_json": decrypt_secret(row["gmail_token_enc"]),
        }


def get_user_settings_public(user_id: str) -> UserSettingsPublic:
    raw = get_user_settings_raw(user_id)
    return UserSettingsPublic(
        llm_provider=raw["llm_provider"],
        ollama_base_url=raw["ollama_base_url"],
        ollama_model=raw["ollama_model"],
        has_openai_key=bool(raw["openai_api_key"]),
        openai_model=raw["openai_model"],
        has_gemini_key=bool(raw["gemini_api_key"]),
        gemini_model=raw["gemini_model"],
        mail_provider=raw["mail_provider"],
        imap_host=raw["imap_host"],
        imap_port=raw["imap_port"],
        smtp_host=raw["smtp_host"],
        smtp_port=raw["smtp_port"],
        mail_username=raw["mail_username"],
        has_mail_password=bool(raw["mail_password"]),
        gmail_client_id=raw["gmail_client_id"],
        has_gmail_client_secret=bool(raw["gmail_client_secret"]),
        gmail_connected=bool(raw["gmail_token_json"]),
    )


def update_user_settings(user_id: str, patch: UserSettingsUpdate) -> UserSettingsPublic:
    current = get_user_settings_raw(user_id)
    now_iso = datetime.now(timezone.utc).isoformat()

    new_openai_key = (
        patch.openai_api_key if patch.openai_api_key is not None else current["openai_api_key"]
    )
    new_gemini_key = (
        patch.gemini_api_key if patch.gemini_api_key is not None else current["gemini_api_key"]
    )
    new_mail_pw = (
        patch.mail_password if patch.mail_password is not None else current["mail_password"]
    )
    new_gmail_secret = (
        patch.gmail_client_secret
        if patch.gmail_client_secret is not None
        else current["gmail_client_secret"]
    )

    with get_conn() as conn:
        conn.execute(
            """
            UPDATE user_settings SET
                llm_provider = ?,
                ollama_base_url = ?,
                ollama_model = ?,
                openai_api_key_enc = ?,
                openai_model = ?,
                gemini_api_key_enc = ?,
                gemini_model = ?,
                mail_provider = ?,
                imap_host = ?,
                imap_port = ?,
                smtp_host = ?,
                smtp_port = ?,
                mail_username = ?,
                mail_password_enc = ?,
                gmail_client_id = ?,
                gmail_client_secret_enc = ?,
                updated_at = ?
            WHERE user_id = ?
            """,
            (
                patch.llm_provider if patch.llm_provider is not None else current["llm_provider"],
                patch.ollama_base_url if patch.ollama_base_url is not None else current["ollama_base_url"],
                patch.ollama_model if patch.ollama_model is not None else current["ollama_model"],
                encrypt_secret(new_openai_key),
                patch.openai_model if patch.openai_model is not None else current["openai_model"],
                encrypt_secret(new_gemini_key),
                patch.gemini_model if patch.gemini_model is not None else current["gemini_model"],
                patch.mail_provider if patch.mail_provider is not None else current["mail_provider"],
                patch.imap_host if patch.imap_host is not None else current["imap_host"],
                patch.imap_port if patch.imap_port is not None else current["imap_port"],
                patch.smtp_host if patch.smtp_host is not None else current["smtp_host"],
                patch.smtp_port if patch.smtp_port is not None else current["smtp_port"],
                patch.mail_username if patch.mail_username is not None else current["mail_username"],
                encrypt_secret(new_mail_pw),
                patch.gmail_client_id if patch.gmail_client_id is not None else current["gmail_client_id"],
                encrypt_secret(new_gmail_secret),
                now_iso,
                user_id,
            ),
        )
    return get_user_settings_public(user_id)


def save_user_gmail_token(user_id: str, token_json: str) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            "UPDATE user_settings SET gmail_token_enc = ?, mail_provider = 'gmail', updated_at = ? WHERE user_id = ?",
            (encrypt_secret(token_json), now_iso, user_id),
        )


# ------------------------------------------------------------------------------
# Scoped Emails, Action Items, Digests & Drafts
# ------------------------------------------------------------------------------

def _row_to_email(conn: _CompatConn, row: Any) -> EmailRecord:
    action_rows = conn.execute(
        "SELECT id, email_id, description, due_date, completed FROM action_items WHERE email_id = ?",
        (row["id"],),
    ).fetchall()
    action_items = [
        ActionItem(
            id=a["id"],
            email_id=a["email_id"],
            description=a["description"],
            due_date=a["due_date"],
            completed=bool(a["completed"]),
        )
        for a in action_rows
    ]
    deadlines = [ExtractedDeadline(**d) for d in json.loads(row["deadlines_json"] or "[]")]
    amounts = [ExtractedAmount(**a) for a in json.loads(row["amounts_json"] or "[]")]
    key_entities = json.loads(row["key_entities_json"] or "[]")

    return EmailRecord(
        id=row["id"],
        message_id=row["message_id"],
        thread_id=row["thread_id"],
        sender_name=row["sender_name"],
        sender_email=row["sender_email"],
        subject=row["subject"],
        body=row["body"],
        snippet=row["snippet"],
        received_at=row["received_at"],
        category=EmailCategory(row["category"]),
        priority=PriorityLevel(row["priority"]),
        summary=row["summary"],
        deadlines=deadlines,
        amounts=amounts,
        action_items=action_items,
        key_entities=key_entities,
        is_read=bool(row["is_read"]),
        source=row["source"],
    )


def email_exists_by_message_id(user_id: str, message_id: str) -> Optional[EmailRecord]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM emails WHERE user_id = ? AND message_id = ?",
            (user_id, message_id),
        ).fetchone()
        return _row_to_email(conn, row) if row else None


def upsert_email_with_classification(
    user_id: str, raw: RawEmail, classification: EmailClassification
) -> tuple[EmailRecord, bool]:
    with get_conn() as conn:
        existing = conn.execute(
            "SELECT * FROM emails WHERE user_id = ? AND message_id = ?",
            (user_id, raw.message_id),
        ).fetchone()
        if existing:
            return _row_to_email(conn, existing), False

        email_id = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        snippet = raw.snippet or raw.body[:160].replace("\n", " ").strip()

        conn.execute(
            """
            INSERT INTO emails (
                id, user_id, message_id, thread_id, sender_name, sender_email, subject, body,
                snippet, received_at, category, priority, summary, deadlines_json,
                amounts_json, key_entities_json, is_read, source, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                email_id,
                user_id,
                raw.message_id,
                raw.thread_id,
                raw.sender_name,
                raw.sender_email,
                raw.subject,
                raw.body,
                snippet,
                raw.received_at,
                classification.category.value,
                classification.priority.value,
                classification.summary,
                json.dumps([d.model_dump() for d in classification.deadlines]),
                json.dumps([a.model_dump() for a in classification.amounts]),
                json.dumps(classification.key_entities),
                1 if raw.is_read else 0,
                raw.source,
                now_iso,
            ),
        )

        default_due = classification.deadlines[0].date if classification.deadlines else None
        for item_text in classification.action_items:
            conn.execute(
                """
                INSERT INTO action_items (id, user_id, email_id, description, due_date, completed)
                VALUES (?, ?, ?, ?, ?, 0)
                """,
                (str(uuid.uuid4()), user_id, email_id, item_text, default_due),
            )

        row = conn.execute("SELECT * FROM emails WHERE id = ?", (email_id,)).fetchone()
        return _row_to_email(conn, row), True


def _window_cutoff(time_window: Optional[str]) -> Optional[str]:
    if not time_window or time_window == "all":
        return None
    now = datetime.now(timezone.utc)
    deltas = {
        "24h": timedelta(hours=24),
        "7d": timedelta(days=7),
        "30d": timedelta(days=30),
    }
    delta = deltas.get(time_window)
    return (now - delta).isoformat() if delta else None


def list_emails(
    user_id: str,
    category: Optional[str] = None,
    search: Optional[str] = None,
    priority: Optional[str] = None,
    time_window: Optional[str] = None,
    sender: Optional[str] = None,
) -> list[EmailRecord]:
    clauses: list[str] = ["user_id = ?"]
    params: list[str] = [user_id]

    if category and category != "All":
        clauses.append("category = ?")
        params.append(category)
    if priority and priority != "All":
        clauses.append("priority = ?")
        params.append(priority)
    if sender:
        clauses.append("(LOWER(sender_name) LIKE ? OR LOWER(sender_email) LIKE ?)")
        s = f"%{sender.lower()}%"
        params.extend([s, s])
    if search:
        clauses.append(
            "(LOWER(subject) LIKE ? OR LOWER(body) LIKE ? OR LOWER(summary) LIKE ? "
            "OR LOWER(sender_name) LIKE ? OR LOWER(sender_email) LIKE ? OR LOWER(key_entities_json) LIKE ?)"
        )
        q = f"%{search.lower()}%"
        params.extend([q, q, q, q, q, q])

    cutoff = _window_cutoff(time_window)
    if cutoff:
        clauses.append("received_at >= ?")
        params.append(cutoff)

    sql = f"SELECT * FROM emails WHERE {' AND '.join(clauses)} ORDER BY received_at DESC"
    with get_conn() as conn:
        rows = conn.execute(sql, params).fetchall()
        return [_row_to_email(conn, r) for r in rows]


def get_email_by_id(user_id: str, email_id: str) -> Optional[EmailRecord]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM emails WHERE id = ? AND user_id = ?", (email_id, user_id)
        ).fetchone()
        return _row_to_email(conn, row) if row else None


def toggle_email_read(
    user_id: str, email_id: str, is_read: Optional[bool] = None
) -> Optional[EmailRecord]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT is_read FROM emails WHERE id = ? AND user_id = ?", (email_id, user_id)
        ).fetchone()
        if not row:
            return None
        new_val = (1 if is_read else 0) if is_read is not None else (0 if row["is_read"] else 1)
        conn.execute(
            "UPDATE emails SET is_read = ? WHERE id = ? AND user_id = ?",
            (new_val, email_id, user_id),
        )
        updated = conn.execute("SELECT * FROM emails WHERE id = ?", (email_id,)).fetchone()
        return _row_to_email(conn, updated)


def toggle_action_item(
    user_id: str, action_id: str, completed: Optional[bool] = None
) -> Optional[ActionItem]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM action_items WHERE id = ? AND user_id = ?", (action_id, user_id)
        ).fetchone()
        if not row:
            return None
        new_val = (1 if completed else 0) if completed is not None else (0 if row["completed"] else 1)
        conn.execute(
            "UPDATE action_items SET completed = ? WHERE id = ? AND user_id = ?",
            (new_val, action_id, user_id),
        )
        updated = conn.execute("SELECT * FROM action_items WHERE id = ?", (action_id,)).fetchone()
        return ActionItem(
            id=updated["id"],
            email_id=updated["email_id"],
            description=updated["description"],
            due_date=updated["due_date"],
            completed=bool(updated["completed"]),
        )


def list_action_items_with_email(user_id: str) -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT a.id, a.email_id, a.description, a.due_date, a.completed,
                   e.subject, e.sender_name, e.sender_email, e.priority, e.category, e.received_at
            FROM action_items a
            JOIN emails e ON a.email_id = e.id
            WHERE a.user_id = ?
            ORDER BY a.completed ASC, e.received_at DESC
            """,
            (user_id,),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "email_id": r["email_id"],
                "description": r["description"],
                "due_date": r["due_date"],
                "completed": bool(r["completed"]),
                "email_subject": r["subject"],
                "sender_name": r["sender_name"],
                "sender_email": r["sender_email"],
                "priority": r["priority"],
                "category": r["category"],
                "received_at": r["received_at"],
            }
            for r in rows
        ]


def save_digest(user_id: str, report: InboxDigestReport) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO digest_reports (id, user_id, time_window, generated_at, report_json)
            VALUES (?, ?, ?, ?, ?)
            """,
            (report.id, user_id, report.time_window, report.generated_at, report.model_dump_json()),
        )


def get_latest_digest(user_id: str, time_window: str = "all") -> Optional[InboxDigestReport]:
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT report_json FROM digest_reports
            WHERE user_id = ? AND time_window = ?
            ORDER BY generated_at DESC LIMIT 1
            """,
            (user_id, time_window),
        ).fetchone()
        if not row:
            return None
        return InboxDigestReport.model_validate_json(row["report_json"])


def create_draft(
    user_id: str,
    to_email: str,
    to_name: str,
    subject: str,
    body: str,
    email_id: Optional[str] = None,
) -> DraftPreview:
    draft_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO drafts (id, user_id, email_id, to_email, to_name, subject, body, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?)
            """,
            (draft_id, user_id, email_id, to_email, to_name, subject, body, now_iso),
        )
    return DraftPreview(
        id=draft_id,
        email_id=email_id,
        to_email=to_email,
        to_name=to_name,
        subject=subject,
        body=body,
        status="draft",
        created_at=now_iso,
    )


def list_drafts(user_id: str) -> list[DraftPreview]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM drafts WHERE user_id = ? ORDER BY created_at DESC", (user_id,)
        ).fetchall()
        return [
            DraftPreview(
                id=r["id"],
                email_id=r["email_id"],
                to_email=r["to_email"],
                to_name=r["to_name"],
                subject=r["subject"],
                body=r["body"],
                status=r["status"],
                created_at=r["created_at"],
            )
            for r in rows
        ]


def get_draft_by_id(user_id: str, draft_id: str) -> Optional[DraftPreview]:
    with get_conn() as conn:
        r = conn.execute(
            "SELECT * FROM drafts WHERE id = ? AND user_id = ?", (draft_id, user_id)
        ).fetchone()
        if not r:
            return None
        return DraftPreview(
            id=r["id"],
            email_id=r["email_id"],
            to_email=r["to_email"],
            to_name=r["to_name"],
            subject=r["subject"],
            body=r["body"],
            status=r["status"],
            created_at=r["created_at"],
        )


def update_draft(
    user_id: str,
    draft_id: str,
    subject: Optional[str] = None,
    body: Optional[str] = None,
    status: Optional[str] = None,
) -> Optional[DraftPreview]:
    with get_conn() as conn:
        r = conn.execute(
            "SELECT * FROM drafts WHERE id = ? AND user_id = ?", (draft_id, user_id)
        ).fetchone()
        if not r:
            return None
        new_subject = subject if subject is not None else r["subject"]
        new_body = body if body is not None else r["body"]
        new_status = status if status is not None else r["status"]
        conn.execute(
            "UPDATE drafts SET subject = ?, body = ?, status = ? WHERE id = ? AND user_id = ?",
            (new_subject, new_body, new_status, draft_id, user_id),
        )
        updated = conn.execute("SELECT * FROM drafts WHERE id = ?", (draft_id,)).fetchone()
        return DraftPreview(
            id=updated["id"],
            email_id=updated["email_id"],
            to_email=updated["to_email"],
            to_name=updated["to_name"],
            subject=updated["subject"],
            body=updated["body"],
            status=updated["status"],
            created_at=updated["created_at"],
        )
