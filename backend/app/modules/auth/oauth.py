"""What every external sign-in provider (Google, GitHub) gives the auth service."""

from dataclasses import dataclass
from typing import Literal, Protocol
from urllib.parse import urlsplit

OAuthProviderName = Literal["google", "github"]
OAUTH_PROVIDERS: tuple[OAuthProviderName, ...] = ("google", "github")


@dataclass(frozen=True, slots=True)
class OAuthIdentity:
    sub: str  # the provider's stable account id (never the email, which can change)
    email: str  # lower-cased
    email_verified: bool  # the provider has proven the person owns this address
    name: str | None
    picture: str | None  # https URL on the provider's image host, or None


class OAuthProvider(Protocol):
    """Authorization-code flow with PKCE. Replaced by a fake in tests.

    `nonce` binds an OpenID Connect ID token to this sign-in; providers without ID tokens
    (GitHub) ignore it.
    """

    def authorization_url(self, *, state: str, nonce: str, code_challenge: str) -> str: ...

    async def exchange_code(
        self, *, code: str, code_verifier: str, nonce: str
    ) -> OAuthIdentity: ...


def clean_name(value: object) -> str | None:
    return (value.strip()[:100] or None) if isinstance(value, str) else None


def safe_picture(value: object, host_suffix: str) -> str | None:
    """Keep only https images on the provider's image host (the CSP allows exactly those)."""
    if not isinstance(value, str) or len(value) > 1024:
        return None
    try:
        parts = urlsplit(value)
        port = parts.port
    except ValueError:
        return None
    host = parts.hostname or ""
    if (
        parts.scheme != "https"
        or parts.username is not None
        or port is not None
        or not (host == host_suffix or host.endswith(f".{host_suffix}"))
    ):
        return None
    return value
