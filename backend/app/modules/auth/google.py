"""Google sign-in: OpenID Connect authorization-code flow with PKCE.

Only the backend talks to Google. The ID token returned by Google's token endpoint is still
fully verified (signature against Google's published keys, issuer, audience, expiry, nonce).
"""

from typing import Any
from urllib.parse import urlencode

import httpx
import jwt
from starlette.concurrency import run_in_threadpool

from app.core.config import Settings
from app.core.exceptions import UnauthorizedError
from app.core.security import constant_time_equals
from app.modules.auth.oauth import OAuthIdentity, clean_name, safe_picture

AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"  # noqa: S105 - URL, not a secret
JWKS_URI = "https://www.googleapis.com/oauth2/v3/certs"
ISSUERS = ("https://accounts.google.com", "accounts.google.com")

# Google's signing keys, cached in-process (PyJWKClient refreshes them when they rotate).
_jwks_client = jwt.PyJWKClient(JWKS_URI, cache_jwk_set=True, lifespan=3600, timeout=10)


PICTURE_HOST = "googleusercontent.com"


class GoogleOAuthClient:
    def __init__(self, settings: Settings) -> None:
        self.client_id = settings.google_client_id
        self.client_secret = settings.google_client_secret.get_secret_value()
        self.redirect_uri = settings.google_callback_url

    def authorization_url(self, *, state: str, nonce: str, code_challenge: str) -> str:
        params = {
            "client_id": self.client_id,
            "redirect_uri": self.redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "nonce": nonce,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
        return f"{AUTHORIZATION_ENDPOINT}?{urlencode(params)}"

    async def exchange_code(self, *, code: str, code_verifier: str, nonce: str) -> OAuthIdentity:
        async with httpx.AsyncClient(timeout=10) as http:
            response = await http.post(
                TOKEN_ENDPOINT,
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "code_verifier": code_verifier,
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "redirect_uri": self.redirect_uri,
                },
                headers={"Accept": "application/json"},
            )
        if response.status_code != 200:
            raise UnauthorizedError("Google sign-in failed.", code="google_exchange_failed")
        id_token = response.json().get("id_token")
        if not isinstance(id_token, str):
            raise UnauthorizedError("Google sign-in failed.", code="google_no_id_token")
        claims = await run_in_threadpool(self._verify_id_token, id_token)
        return identity_from_claims(claims, nonce)

    def _verify_id_token(self, id_token: str) -> dict[str, Any]:
        try:
            signing_key = _jwks_client.get_signing_key_from_jwt(id_token)
            claims: dict[str, Any] = jwt.decode(
                id_token,
                signing_key.key,
                algorithms=["RS256"],
                audience=self.client_id,
                issuer=ISSUERS,
                options={"require": ["exp", "iat", "iss", "aud", "sub"]},
                leeway=30,
            )
        except jwt.PyJWTError as exc:
            raise UnauthorizedError(
                "Google sign-in failed.", code="google_invalid_id_token"
            ) from exc
        return claims


def identity_from_claims(claims: dict[str, Any], expected_nonce: str) -> OAuthIdentity:
    nonce = claims.get("nonce")
    if not isinstance(nonce, str) or not constant_time_equals(nonce, expected_nonce):
        raise UnauthorizedError("Google sign-in failed.", code="google_nonce_mismatch")
    sub, email = claims.get("sub"), claims.get("email")
    if not isinstance(sub, str) or not isinstance(email, str):
        raise UnauthorizedError("Google sign-in failed.", code="google_missing_claims")
    return OAuthIdentity(
        sub=sub,
        email=email.lower(),
        email_verified=claims.get("email_verified") is True,
        name=clean_name(claims.get("name")),
        picture=safe_picture(claims.get("picture"), PICTURE_HOST),
    )
