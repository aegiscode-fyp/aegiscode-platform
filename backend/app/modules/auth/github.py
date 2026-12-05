"""GitHub sign-in: OAuth 2.0 authorization-code flow with PKCE (OAuth App).

GitHub has no ID token, so the identity comes from its REST API, called with the short-lived
access token right after the exchange. The token is used for these two reads only and is never
stored. Scopes: `read:user` (profile) and `user:email` (to learn which address GitHub verified).
"""

from typing import Any
from urllib.parse import urlencode

import httpx
from pydantic import EmailStr, TypeAdapter, ValidationError

from app.core.config import Settings
from app.core.exceptions import UnauthorizedError
from app.modules.auth.oauth import OAuthIdentity, clean_name, safe_picture

AUTHORIZATION_ENDPOINT = "https://github.com/login/oauth/authorize"
TOKEN_ENDPOINT = "https://github.com/login/oauth/access_token"  # noqa: S105 - URL, not a secret
API = "https://api.github.com"
API_HEADERS = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
PICTURE_HOST = "avatars.githubusercontent.com"
_EMAIL = TypeAdapter(EmailStr)
SCOPES = "read:user user:email"


def _failed(code: str) -> UnauthorizedError:
    return UnauthorizedError("GitHub sign-in failed.", code=code)


class GitHubOAuthClient:
    def __init__(self, settings: Settings) -> None:
        self.client_id = settings.github_client_id
        self.client_secret = settings.github_client_secret.get_secret_value()
        self.redirect_uri = settings.github_callback_url

    def authorization_url(self, *, state: str, nonce: str, code_challenge: str) -> str:
        del nonce  # OAuth only: there is no ID token to bind it to
        params = {
            "client_id": self.client_id,
            "redirect_uri": self.redirect_uri,
            "scope": SCOPES,
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "allow_signup": "true",
        }
        return f"{AUTHORIZATION_ENDPOINT}?{urlencode(params)}"

    async def exchange_code(self, *, code: str, code_verifier: str, nonce: str) -> OAuthIdentity:
        del nonce
        async with httpx.AsyncClient(timeout=10) as http:
            response = await http.post(
                TOKEN_ENDPOINT,
                data={
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "code": code,
                    "code_verifier": code_verifier,
                    "redirect_uri": self.redirect_uri,
                },
                headers={"Accept": "application/json"},
            )
            # GitHub answers 200 even for a bad code, with {"error": ...} instead of a token.
            token = response.json().get("access_token") if response.status_code == 200 else None
            if not isinstance(token, str) or not token:
                raise _failed("github_exchange_failed")
            headers = {**API_HEADERS, "Authorization": f"Bearer {token}"}
            user = await http.get(f"{API}/user", headers=headers)
            emails = await http.get(f"{API}/user/emails", headers=headers)
        if user.status_code != 200 or emails.status_code != 200:
            raise _failed("github_api_failed")
        return identity_from_api(user.json(), emails.json())


def identity_from_api(user: Any, emails: Any) -> OAuthIdentity:
    """Build the identity from GET /user and GET /user/emails.

    Only the *primary* address, and only if GitHub has verified it, may be used to find or link
    an existing account. Without one, the sign-in is refused (github_email_unverified).
    """
    if not isinstance(user, dict) or not isinstance(emails, list):
        raise _failed("github_bad_response")
    account_id = user.get("id")
    # bool is a subclass of int: refuse it explicitly.
    if not isinstance(account_id, int) or isinstance(account_id, bool) or account_id <= 0:
        raise _failed("github_bad_response")
    primary = next((e for e in emails if isinstance(e, dict) and e.get("primary") is True), None)
    address = primary.get("email") if primary else None
    try:
        if not isinstance(address, str) or len(address) > 254:
            raise ValueError
        _EMAIL.validate_python(address)
    except (ValueError, ValidationError) as exc:
        raise UnauthorizedError(
            "Your GitHub account has no usable email.", code="github_email_unverified"
        ) from exc
    return OAuthIdentity(
        sub=str(account_id),
        email=address.lower(),
        email_verified=primary is not None and primary.get("verified") is True,
        name=clean_name(user.get("name")) or clean_name(user.get("login")),
        picture=safe_picture(user.get("avatar_url"), PICTURE_HOST),
    )
