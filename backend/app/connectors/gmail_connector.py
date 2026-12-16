import base64
import email.utils
import json
from datetime import datetime, timezone
from email.mime.text import MIMEText
from typing import Optional

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build

from app.config import settings
from app.connectors.base import EmailConnector
from app.models import RawEmail

GMAIL_SCOPES = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/gmail.compose",
]


class GmailConnector(EmailConnector):
    """Per-user Gmail API connector using dashboard-configured OAuth 2.0 credentials."""

    def __init__(
        self,
        client_id: str = "",
        client_secret: str = "",
        token_json: str = "",
        on_token_refresh=None,
    ) -> None:
        self.client_id = client_id or settings.google_client_id
        self.client_secret = client_secret or settings.google_client_secret
        self.token_json = token_json
        self.on_token_refresh = on_token_refresh

    def source_name(self) -> str:
        return "gmail"

    def is_configured(self) -> bool:
        return bool(self.client_id and self.client_secret)

    def _load_credentials(self) -> Optional[Credentials]:
        if not self.token_json:
            return None
        try:
            info = json.loads(self.token_json)
            creds = Credentials.from_authorized_user_info(info, GMAIL_SCOPES)
            if creds and creds.expired and creds.refresh_token:
                creds.refresh(Request())
                refreshed = creds.to_json()
                self.token_json = refreshed
                if self.on_token_refresh:
                    self.on_token_refresh(refreshed)
            return creds if creds and creds.valid else None
        except Exception:
            return None

    def is_connected(self) -> bool:
        return self.is_configured() and self._load_credentials() is not None

    def _client_config(self) -> dict:
        return {
            "web": {
                "client_id": self.client_id,
                "client_secret": self.client_secret,
                "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                "token_uri": "https://oauth2.googleapis.com/token",
                "redirect_uris": [settings.google_redirect_uri],
            }
        }

    def get_authorization_url(self, state: str = "") -> str:
        if not self.is_configured():
            raise ValueError("Gmail Client ID and Client Secret must be configured in Dashboard Settings.")
        flow = Flow.from_client_config(
            self._client_config(),
            scopes=GMAIL_SCOPES,
            redirect_uri=settings.google_redirect_uri,
        )
        auth_url, _ = flow.authorization_url(
            access_type="offline",
            include_granted_scopes="true",
            prompt="consent",
            state=state,
        )
        return auth_url

    def exchange_code(self, code: str) -> str:
        if not self.is_configured():
            raise ValueError("Gmail Client ID and Client Secret must be configured.")
        flow = Flow.from_client_config(
            self._client_config(),
            scopes=GMAIL_SCOPES,
            redirect_uri=settings.google_redirect_uri,
        )
        flow.fetch_token(code=code)
        return flow.credentials.to_json()

    def _extract_body(self, payload: dict) -> str:
        if "parts" in payload:
            for part in payload["parts"]:
                if part.get("mimeType") == "text/plain" and part.get("body", {}).get("data"):
                    return base64.urlsafe_b64decode(part["body"]["data"]).decode("utf-8", errors="replace")
            for part in payload["parts"]:
                nested = self._extract_body(part)
                if nested:
                    return nested
        data = payload.get("body", {}).get("data")
        if data:
            return base64.urlsafe_b64decode(data).decode("utf-8", errors="replace")
        return ""

    def fetch_emails(self, max_results: int = 20) -> list[RawEmail]:
        creds = self._load_credentials()
        if not creds:
            raise RuntimeError("Gmail is not connected. Complete OAuth 2.0 sign-in in Dashboard Settings.")

        service = build("gmail", "v1", credentials=creds, cache_discovery=False)
        resp = service.users().messages().list(userId="me", maxResults=max_results).execute()
        messages = resp.get("messages", [])

        results: list[RawEmail] = []
        for m in messages:
            detail = (
                service.users()
                .messages()
                .get(userId="me", id=m["id"], format="full")
                .execute()
            )
            headers = {
                h["name"].lower(): h["value"]
                for h in detail.get("payload", {}).get("headers", [])
            }
            raw_from = headers.get("from", "Unknown <unknown@example.com>")
            sender_name, sender_email = email.utils.parseaddr(raw_from)
            sender_name = sender_name or sender_email or "Unknown"

            date_str = headers.get("date", "")
            try:
                parsed_dt = email.utils.parsedate_to_datetime(date_str)
                if parsed_dt.tzinfo is None:
                    parsed_dt = parsed_dt.replace(tzinfo=timezone.utc)
                received_at = parsed_dt.astimezone(timezone.utc).isoformat()
            except Exception:
                received_at = datetime.now(timezone.utc).isoformat()

            body = self._extract_body(detail.get("payload", {})) or detail.get("snippet", "")
            labels = detail.get("labelIds", [])

            results.append(
                RawEmail(
                    message_id=detail["id"],
                    thread_id=detail.get("threadId", detail["id"]),
                    sender_name=sender_name,
                    sender_email=sender_email,
                    subject=headers.get("subject", "(No Subject)"),
                    body=body,
                    snippet=detail.get("snippet", ""),
                    received_at=received_at,
                    is_read="UNREAD" not in labels,
                    source="gmail",
                )
            )
        return results

    def send_email(self, to_email: str, subject: str, body: str) -> dict:
        creds = self._load_credentials()
        if not creds:
            raise RuntimeError("Gmail is not connected.")
        service = build("gmail", "v1", credentials=creds, cache_discovery=False)
        msg = MIMEText(body)
        msg["to"] = to_email
        msg["subject"] = subject
        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("utf-8")
        sent = service.users().messages().send(userId="me", body={"raw": raw}).execute()
        return {"status": "sent", "mode": "gmail", "id": sent.get("id"), "to": to_email}
