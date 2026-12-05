"""Application settings, read from environment variables (and ../.env for local development)."""

from email.utils import parseaddr
from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from starlette.requests import HTTPConnection

Environment = Literal["development", "test", "production"]
SmtpSecurity = Literal["starttls", "tls", "none"]

_WEAK_SECRET_MARKERS = (
    "changeme",
    "change_me",
    "change-me",
    "your-secret",
    "your_secret",
    "placeholder",
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: Environment = "development"
    app_name: str = "AegisCode Platform API"

    # --- Database ---
    mongo_uri: SecretStr
    mongo_db: str = "aegiscode"

    # --- Tokens / sessions ---
    jwt_secret: SecretStr
    jwt_issuer: str = "aegiscode-platform"
    jwt_audience: str = "aegiscode-dashboard"
    access_token_ttl_seconds: int = Field(default=15 * 60, ge=60, le=60 * 60)
    refresh_token_ttl_seconds: int = Field(default=7 * 24 * 3600, ge=3600, le=30 * 24 * 3600)
    # Two refreshes racing each other (e.g. two browser tabs) must not be treated as token theft.
    refresh_reuse_grace_seconds: int = Field(default=20, ge=0, le=120)

    # --- Web ---
    frontend_origin: str = "http://localhost:3000"
    extra_allowed_origins: list[str] = Field(default_factory=list)

    # --- Google sign-in (optional) ---
    google_client_id: str = ""
    google_client_secret: SecretStr = SecretStr("")
    google_redirect_uri: str = ""  # defaults to {frontend_origin}/api/v1/auth/google/callback

    # --- GitHub sign-in (optional; a GitHub "OAuth App") ---
    github_client_id: str = ""
    github_client_secret: SecretStr = SecretStr("")
    github_redirect_uri: str = ""  # defaults to {frontend_origin}/api/v1/auth/github/callback

    # --- Email (optional: verification, password reset and invitations need it) ---
    smtp_host: str = ""
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_username: str = ""
    smtp_password: SecretStr = SecretStr("")
    # starttls: port 587 (Gmail, Brevo) · tls: port 465 · none: local Mailpit only
    smtp_security: SmtpSecurity = "starttls"
    smtp_timeout_seconds: float = Field(default=15, gt=0, le=60)
    mail_from: str = ""  # e.g. "AegisCode <no-reply@aegiscode.me>"
    mail_backend: Literal["smtp", "memory"] = "smtp"  # "memory" keeps messages in a list (tests)

    # --- Limits ---
    max_request_body_bytes: int = 256 * 1024
    ingest_max_body_bytes: int = 5 * 1024 * 1024
    ingest_max_findings: int = 10_000
    # Worker processes for PDF export (WeasyPrint is CPU-bound); also the most renders at once.
    pdf_workers: int = Field(default=2, ge=1, le=16)

    # --- Logging ---
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    log_format: Literal["json", "text", "auto"] = "auto"  # auto: json in production

    @field_validator("frontend_origin")
    @classmethod
    def _strip_trailing_slash(cls, value: str) -> str:
        return value.rstrip("/")

    @model_validator(mode="after")
    def _check_secrets(self) -> Settings:
        secret = self.jwt_secret.get_secret_value()
        if len(secret) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters of randomness")
        if self.app_env == "production" and any(m in secret.lower() for m in _WEAK_SECRET_MARKERS):
            raise ValueError("JWT_SECRET looks like a placeholder; generate a random one")
        if self.google_client_id and not self.google_client_secret.get_secret_value():
            raise ValueError("GOOGLE_CLIENT_SECRET is required when GOOGLE_CLIENT_ID is set")
        if self.github_client_id and not self.github_client_secret.get_secret_value():
            raise ValueError("GITHUB_CLIENT_SECRET is required when GITHUB_CLIENT_ID is set")
        if self.email_enabled:
            _, address = parseaddr(self.mail_from)
            if "@" not in address or any(c in self.mail_from for c in "\r\n"):
                raise ValueError(
                    'MAIL_FROM must be an address such as "AegisCode <no-reply@example.com>"'
                )
        if self.is_production and self.smtp_host and self.smtp_security == "none":
            # Reset and invitation links are bearer secrets: never send them unencrypted.
            raise ValueError("SMTP_SECURITY=none is not allowed in production; use starttls or tls")
        return self

    # --- Derived values ---
    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def effective_log_format(self) -> Literal["json", "text"]:
        if self.log_format == "auto":
            return "json" if self.is_production else "text"
        return self.log_format

    @property
    def allowed_origins(self) -> list[str]:
        return [self.frontend_origin, *(o.rstrip("/") for o in self.extra_allowed_origins)]

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id)

    @property
    def github_enabled(self) -> bool:
        return bool(self.github_client_id)

    @property
    def email_enabled(self) -> bool:
        return self.mail_backend == "memory" or bool(self.smtp_host)

    @property
    def google_callback_url(self) -> str:
        return self.google_redirect_uri or f"{self.frontend_origin}/api/v1/auth/google/callback"

    @property
    def github_callback_url(self) -> str:
        return self.github_redirect_uri or f"{self.frontend_origin}/api/v1/auth/github/callback"

    @property
    def cookie_secure(self) -> bool:
        return self.is_production


@lru_cache
def get_settings() -> Settings:
    return Settings()  # values come from the environment


def settings_from_request(request: HTTPConnection) -> Settings:
    """FastAPI dependency: the settings the running app was created with (app.state.settings)."""
    settings: Settings = request.app.state.settings
    return settings
