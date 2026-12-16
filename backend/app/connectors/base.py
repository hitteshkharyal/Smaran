from abc import ABC, abstractmethod
from app.models import RawEmail


class EmailConnector(ABC):
    """Abstract interface for email providers (Demo Mock Inbox, Gmail OAuth 2.0, etc.)."""

    @abstractmethod
    def source_name(self) -> str:
        """Return identifier for the connector ('demo' or 'gmail')."""

    @abstractmethod
    def is_connected(self) -> bool:
        """Return whether the connector is ready to fetch emails."""

    @abstractmethod
    def fetch_emails(self, max_results: int = 25) -> list[RawEmail]:
        """Fetch raw emails from the source."""

    @abstractmethod
    def send_email(self, to_email: str, subject: str, body: str) -> dict:
        """Send an email ONLY after explicit user confirmation."""
