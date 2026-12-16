from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=[str(ROOT_DIR / ".env"), ".env"],
        env_file_encoding="utf-8",
        extra="ignore",
    )

    email_mode: str = "demo"  # "demo" | "gmail"
    database_path: str = str(ROOT_DIR / "smart_mailer.db")
    frontend_url: str = "http://localhost:5173"

    llm_provider: str = "auto"  # "auto" | "openai" | "gemini" | "fallback"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    openai_base_url: str = "https://api.openai.com/v1"

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"

    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/api/auth/gmail/callback"
    google_token_path: str = str(ROOT_DIR / "gmail_token.json")


settings = Settings()
