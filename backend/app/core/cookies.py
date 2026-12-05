"""Session cookie names and flags, in one place.

Production uses cookie name prefixes the browser enforces:
  * ``__Host-``   : Secure, Path=/, no Domain -> cannot be set or overwritten by a subdomain
  * ``__Secure-`` : Secure (used for the refresh cookie, which is scoped to the auth path)
Local development over http://localhost cannot use Secure cookies, so plain names are used there.
"""

from dataclasses import dataclass
from typing import Literal

from starlette.responses import Response

from app.core.config import Settings

AUTH_PATH = "/api/v1/auth"


@dataclass(frozen=True, slots=True)
class CookieNames:
    access: str  # HttpOnly JWT, sent with every API call
    refresh: str  # HttpOnly opaque token, only sent to /api/v1/auth
    csrf: str  # readable by JS on purpose (double-submit), useless to a cross-site attacker
    session_hint: str  # non-secret "1" flag so the Next.js proxy can redirect signed-out users
    oauth_state: str  # HttpOnly signed state for the Google / GitHub round-trip


def cookie_names(settings: Settings) -> CookieNames:
    if settings.cookie_secure:
        return CookieNames(
            access="__Host-aegis_access",
            refresh="__Secure-aegis_refresh",
            csrf="__Host-aegis_csrf",
            session_hint="__Host-aegis_session",
            oauth_state="__Secure-aegis_oauth",
        )
    return CookieNames(
        access="aegis_access",
        refresh="aegis_refresh",
        csrf="aegis_csrf",
        session_hint="aegis_session",
        oauth_state="aegis_oauth",
    )


class SessionCookies:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.names = cookie_names(settings)

    def _set(
        self,
        response: Response,
        key: str,
        value: str,
        *,
        max_age: int,
        path: str = "/",
        httponly: bool = True,
        samesite: Literal["lax", "strict"] = "lax",
    ) -> None:
        response.set_cookie(
            key,
            value,
            max_age=max_age,
            path=path,
            secure=self.settings.cookie_secure,
            httponly=httponly,
            samesite=samesite,
        )

    def set_session(
        self, response: Response, *, access_token: str, refresh_token: str, csrf_token: str
    ) -> None:
        s = self.settings
        self._set(response, self.names.access, access_token, max_age=s.access_token_ttl_seconds)
        self._set(
            response,
            self.names.refresh,
            refresh_token,
            max_age=s.refresh_token_ttl_seconds,
            path=AUTH_PATH,
            samesite="strict",
        )
        self.set_csrf(response, csrf_token)
        self._set(
            response,
            self.names.session_hint,
            "1",
            max_age=s.refresh_token_ttl_seconds,
            httponly=False,
        )

    def set_csrf(self, response: Response, csrf_token: str) -> None:
        self._set(
            response,
            self.names.csrf,
            csrf_token,
            max_age=self.settings.refresh_token_ttl_seconds,
            httponly=False,
            samesite="strict",
        )

    def clear_session(self, response: Response) -> None:
        for key, path in (
            (self.names.access, "/"),
            (self.names.refresh, AUTH_PATH),
            (self.names.session_hint, "/"),
        ):
            response.delete_cookie(
                key, path=path, secure=self.settings.cookie_secure, httponly=True, samesite="lax"
            )

    def set_oauth_state(self, response: Response, value: str, max_age: int, provider: str) -> None:
        # SameSite=Lax is required: the provider sends the user back with a top-level GET
        # navigation. Scoped to that provider's paths only (/api/v1/auth/github/...).
        self._set(
            response, self.names.oauth_state, value, max_age=max_age, path=_oauth_path(provider)
        )

    def clear_oauth_state(self, response: Response, provider: str) -> None:
        response.delete_cookie(
            self.names.oauth_state,
            path=_oauth_path(provider),
            secure=self.settings.cookie_secure,
            httponly=True,
            samesite="lax",
        )


def _oauth_path(provider: str) -> str:
    return f"{AUTH_PATH}/{provider}"
