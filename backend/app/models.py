from enum import Enum
from typing import Any, Optional
from pydantic import BaseModel, Field


class EmailCategory(str, Enum):
    DEADLINES = "Deadlines & Action Items"
    FINANCE = "Finance & Bills"
    WORK = "Work & Projects"
    TRAVEL = "Travel & Bookings"
    UPDATES = "Updates & Newsletters"
    OTHER = "Other"


class PriorityLevel(str, Enum):
    URGENT = "Urgent"
    HIGH = "High"
    NORMAL = "Normal"
    LOW = "Low"


class RawEmail(BaseModel):
    message_id: str
    thread_id: str
    sender_name: str
    sender_email: str
    subject: str
    body: str
    snippet: str = ""
    received_at: str  # ISO 8601 UTC string
    is_read: bool = False
    source: str = "demo"


class ExtractedDeadline(BaseModel):
    label: str
    date: str  # ISO date or human-readable date string


class ExtractedAmount(BaseModel):
    label: str
    amount: str
    due_date: Optional[str] = None


class ActionItem(BaseModel):
    id: str
    email_id: str
    description: str
    due_date: Optional[str] = None
    completed: bool = False


class EmailClassification(BaseModel):
    category: EmailCategory
    priority: PriorityLevel
    summary: str
    deadlines: list[ExtractedDeadline] = Field(default_factory=list)
    amounts: list[ExtractedAmount] = Field(default_factory=list)
    action_items: list[str] = Field(default_factory=list)
    key_entities: list[str] = Field(default_factory=list)


class EmailRecord(BaseModel):
    id: str
    message_id: str
    thread_id: str
    sender_name: str
    sender_email: str
    subject: str
    body: str
    snippet: str
    received_at: str
    category: EmailCategory
    priority: PriorityLevel
    summary: str
    deadlines: list[ExtractedDeadline] = Field(default_factory=list)
    amounts: list[ExtractedAmount] = Field(default_factory=list)
    action_items: list[ActionItem] = Field(default_factory=list)
    key_entities: list[str] = Field(default_factory=list)
    is_read: bool = False
    source: str = "demo"


class DigestItem(BaseModel):
    email_id: str
    title: str
    detail: str
    priority: PriorityLevel
    due_date: Optional[str] = None
    amount: Optional[str] = None


class InboxDigestReport(BaseModel):
    id: str
    generated_at: str
    time_window: str  # "all" | "24h" | "7d" | "30d"
    total_emails: int
    unread_count: int
    urgent_items: list[DigestItem] = Field(default_factory=list)
    upcoming_deadlines: list[DigestItem] = Field(default_factory=list)
    financial_mentions: list[DigestItem] = Field(default_factory=list)
    pending_followups: list[DigestItem] = Field(default_factory=list)
    category_breakdown: dict[str, int] = Field(default_factory=dict)
    executive_summary: str
    llm_powered: bool = False


class DraftPreview(BaseModel):
    id: str
    email_id: Optional[str] = None
    to_email: str
    to_name: str
    subject: str
    body: str
    status: str = "draft"  # "draft" | "sent" | "discarded"
    created_at: str


class ChatMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str


class ChatRequest(BaseModel):
    message: str
    history: list[ChatMessage] = Field(default_factory=list)


class ToolTrace(BaseModel):
    tool: str
    args: dict[str, Any] = Field(default_factory=dict)
    result_count: Optional[int] = None


class ChatResponse(BaseModel):
    reply: str
    referenced_emails: list[EmailRecord] = Field(default_factory=list)
    draft: Optional[DraftPreview] = None
    tool_traces: list[ToolTrace] = Field(default_factory=list)
    llm_powered: bool = False


class UserPublic(BaseModel):
    id: str
    name: str
    email: str
    role: str  # "admin" | "user"
    created_at: str


class AuthResponse(BaseModel):
    token: str
    user: UserPublic


class SignupRequest(BaseModel):
    name: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class PasswordResetRequestCreate(BaseModel):
    email: str
    reason: str = ""


class PasswordResetRequestItem(BaseModel):
    id: str
    user_id: Optional[str] = None
    email: str
    reason: str
    status: str  # "pending" | "resolved"
    created_at: str
    resolved_at: Optional[str] = None
    resolved_by: Optional[str] = None


class AdminResetPasswordBody(BaseModel):
    user_id: str
    new_password: str
    request_id: Optional[str] = None


class AdminUpdateRoleBody(BaseModel):
    role: str  # "admin" | "user"


class UserSettingsPublic(BaseModel):
    llm_provider: str = "fallback"  # "fallback" | "ollama" | "openai" | "gemini"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2"
    has_openai_key: bool = False
    openai_model: str = "gpt-4o-mini"
    has_gemini_key: bool = False
    gemini_model: str = "gemini-2.5-flash"
    mail_provider: str = "demo"  # "demo" | "imap_smtp" | "gmail"
    imap_host: str = ""
    imap_port: int = 993
    smtp_host: str = ""
    smtp_port: int = 465
    mail_username: str = ""
    has_mail_password: bool = False
    gmail_client_id: str = ""
    has_gmail_client_secret: bool = False
    gmail_connected: bool = False


class UserSettingsUpdate(BaseModel):
    llm_provider: Optional[str] = None
    ollama_base_url: Optional[str] = None
    ollama_model: Optional[str] = None
    openai_api_key: Optional[str] = None
    openai_model: Optional[str] = None
    gemini_api_key: Optional[str] = None
    gemini_model: Optional[str] = None
    mail_provider: Optional[str] = None
    imap_host: Optional[str] = None
    imap_port: Optional[int] = None
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = None
    mail_username: Optional[str] = None
    mail_password: Optional[str] = None
    gmail_client_id: Optional[str] = None
    gmail_client_secret: Optional[str] = None


class OllamaStatus(BaseModel):
    installed: bool
    running: bool
    auto_started: bool = False
    base_url: str
    models: list[str] = Field(default_factory=list)
    message: str = ""
