import email
import email.header
import email.utils
import imaplib
import smtplib
from datetime import datetime, timezone
from email.mime.text import MIMEText

from app.connectors.base import EmailConnector
from app.models import RawEmail


def _decode_header_value(raw_val: str) -> str:
    if not raw_val:
        return ""
    parts = email.header.decode_header(raw_val)
    decoded: list[str] = []
    for chunk, encoding in parts:
        if isinstance(chunk, bytes):
            decoded.append(chunk.decode(encoding or "utf-8", errors="replace"))
        else:
            decoded.append(chunk)
    return "".join(decoded).strip()


def _extract_body_from_message(msg: email.message.Message) -> str:
    if msg.is_multipart():
        for part in msg.walk():
            ctype = part.get_content_type()
            disp = str(part.get("Content-Disposition", ""))
            if ctype == "text/plain" and "attachment" not in disp:
                payload = part.get_payload(decode=True)
                if payload:
                    charset = part.get_content_charset() or "utf-8"
                    return payload.decode(charset, errors="replace")
        for part in msg.walk():
            payload = part.get_payload(decode=True)
            if payload:
                charset = part.get_content_charset() or "utf-8"
                return payload.decode(charset, errors="replace")
        return ""
    payload = msg.get_payload(decode=True)
    if payload:
        charset = msg.get_content_charset() or "utf-8"
        return payload.decode(charset, errors="replace")
    return str(msg.get_payload() or "")


class ImapSmtpConnector(EmailConnector):
    """Per-user IMAP + SMTP connector configured directly from the dashboard."""

    def __init__(
        self,
        imap_host: str,
        imap_port: int,
        smtp_host: str,
        smtp_port: int,
        username: str,
        password: str,
    ) -> None:
        self.imap_host = imap_host.strip()
        self.imap_port = imap_port or 993
        self.smtp_host = smtp_host.strip()
        self.smtp_port = smtp_port or 465
        self.username = username.strip()
        self.password = password

    def source_name(self) -> str:
        return "imap_smtp"

    def is_connected(self) -> bool:
        return bool(self.imap_host and self.username and self.password)

    def fetch_emails(self, max_results: int = 20) -> list[RawEmail]:
        if not self.is_connected():
            raise RuntimeError("IMAP/SMTP credentials are incomplete.")

        results: list[RawEmail] = []
        with imaplib.IMAP4_SSL(self.imap_host, self.imap_port) as imap:
            imap.login(self.username, self.password)
            imap.select("INBOX")
            status, data = imap.search(None, "ALL")
            if status != "OK" or not data or not data[0]:
                return []

            ids = data[0].split()
            recent_ids = ids[-max_results:]
            recent_ids.reverse()

            for num in recent_ids:
                st, msg_data = imap.fetch(num, "(RFC822 FLAGS)")
                if st != "OK" or not msg_data:
                    continue
                raw_bytes = None
                flags_str = ""
                for item in msg_data:
                    if isinstance(item, tuple):
                        flags_str = item[0].decode("utf-8", errors="ignore")
                        raw_bytes = item[1]
                if not raw_bytes:
                    continue

                msg = email.message_from_bytes(raw_bytes)
                msg_id = (msg.get("Message-ID") or f"imap-{num.decode()}").strip()
                thread_id = (msg.get("Thread-Index") or msg.get("In-Reply-To") or msg_id).strip()
                raw_from = _decode_header_value(msg.get("From", ""))
                sender_name, sender_email = email.utils.parseaddr(raw_from)
                sender_name = sender_name or sender_email or "Unknown"
                subject = _decode_header_value(msg.get("Subject", "")) or "(No Subject)"

                date_hdr = msg.get("Date", "")
                try:
                    dt = email.utils.parsedate_to_datetime(date_hdr)
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    received_at = dt.astimezone(timezone.utc).isoformat()
                except Exception:
                    received_at = datetime.now(timezone.utc).isoformat()

                body = _extract_body_from_message(msg).strip()
                is_read = "\\Seen" in flags_str

                results.append(
                    RawEmail(
                        message_id=msg_id,
                        thread_id=thread_id,
                        sender_name=sender_name,
                        sender_email=sender_email or self.username,
                        subject=subject,
                        body=body[:8000],
                        snippet=body[:160].replace("\n", " "),
                        received_at=received_at,
                        is_read=is_read,
                        source="imap_smtp",
                    )
                )
        return results

    def send_email(self, to_email: str, subject: str, body: str) -> dict:
        if not (self.smtp_host and self.username and self.password):
            raise RuntimeError("SMTP host/username/password must be configured in Dashboard Settings.")

        msg = MIMEText(body, "plain", "utf-8")
        msg["Subject"] = subject
        msg["From"] = self.username
        msg["To"] = to_email

        if self.smtp_port == 465:
            with smtplib.SMTP_SSL(self.smtp_host, self.smtp_port, timeout=20) as server:
                server.login(self.username, self.password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(self.smtp_host, self.smtp_port, timeout=20) as server:
                server.starttls()
                server.login(self.username, self.password)
                server.send_message(msg)

        return {"status": "sent", "mode": "imap_smtp", "to": to_email, "subject": subject}
