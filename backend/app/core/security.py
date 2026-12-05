"""Security primitives: password hashing, access tokens, opaque secrets and API keys.

Nothing in here talks to the database; services combine these helpers with repositories.
"""

import base64
import hashlib
import hmac
import re
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from pwdlib import PasswordHash

from app.core.config import Settings

# Argon2id with pwdlib's recommended parameters.
_password_hasher = PasswordHash.recommended()
# Verified against when the account does not exist, so "unknown email" and "wrong password"
# take the same time (no user enumeration through response timing).
_DUMMY_PASSWORD_HASH = _password_hasher.hash(secrets.token_urlsafe(32))

ACCESS_TOKEN_TYPE = "access"  # noqa: S105 - token type label, not a secret
OAUTH_STATE_TYPE = "oauth_state"


# ---------------------------------------------------------------- passwords
def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> tuple[bool, str | None]:
    """Return (is_valid, new_hash_if_parameters_changed). Always does one Argon2 verification."""
    if password_hash is None:
        _password_hasher.verify(password, _DUMMY_PASSWORD_HASH)
        return False, None
    try:
        return _password_hasher.verify_and_update(password, password_hash)
    except Exception:  # malformed hash in the database: treat as a failed login
        return False, None


# ---------------------------------------------------------------- opaque secrets
def generate_token(num_bytes: int = 32) -> str:
    return secrets.token_urlsafe(num_bytes)


def sha256_hex(value: str) -> str:
    """Hash for high-entropy secrets (refresh tokens, API keys). Not for passwords."""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def constant_time_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


# ---------------------------------------------------------------- signed tokens (JWT, HS256)
@dataclass(frozen=True, slots=True)
class AccessTokenClaims:
    user_id: str
    session_id: str


def _now() -> datetime:
    return datetime.now(UTC)


def _encode(settings: Settings, claims: dict[str, Any], ttl: timedelta) -> str:
    now = _now()
    payload = {
        **claims,
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "iat": now,
        "nbf": now,
        "exp": now + ttl,
        "jti": generate_token(12),
    }
    return jwt.encode(payload, settings.jwt_secret.get_secret_value(), algorithm="HS256")


def _decode(settings: Settings, token: str, expected_type: str) -> dict[str, Any] | None:
    try:
        payload: dict[str, Any] = jwt.decode(
            token,
            settings.jwt_secret.get_secret_value(),
            algorithms=["HS256"],  # pinned: never trust the token's own "alg" header
            audience=settings.jwt_audience,
            issuer=settings.jwt_issuer,
            options={"require": ["exp", "iat", "nbf", "iss", "aud", "sub", "typ"]},
            leeway=5,
        )
    except jwt.PyJWTError:
        return None
    if payload.get("typ") != expected_type:
        return None
    return payload


def create_access_token(settings: Settings, *, user_id: str, session_id: str) -> str:
    return _encode(
        settings,
        {"sub": user_id, "sid": session_id, "typ": ACCESS_TOKEN_TYPE},
        timedelta(seconds=settings.access_token_ttl_seconds),
    )


def decode_access_token(settings: Settings, token: str) -> AccessTokenClaims | None:
    payload = _decode(settings, token, ACCESS_TOKEN_TYPE)
    if payload is None:
        return None
    sub, sid = payload.get("sub"), payload.get("sid")
    if not isinstance(sub, str) or not isinstance(sid, str):
        return None
    return AccessTokenClaims(user_id=sub, session_id=sid)


def create_oauth_state_token(settings: Settings, data: dict[str, str], ttl_seconds: int) -> str:
    return _encode(
        settings,
        {"sub": "oauth", "typ": OAUTH_STATE_TYPE, **data},
        timedelta(seconds=ttl_seconds),
    )


def decode_oauth_state_token(settings: Settings, token: str) -> dict[str, Any] | None:
    return _decode(settings, token, OAUTH_STATE_TYPE)


# ---------------------------------------------------------------- project API keys
API_KEY_PREFIX = "aegis"
_API_KEY_RE = re.compile(r"^aegis_([a-z0-9]{8})_([A-Za-z0-9_-]{43})$")


@dataclass(frozen=True, slots=True)
class GeneratedApiKey:
    plaintext: str  # shown to the admin exactly once, never stored
    prefix: str  # stored, lets people recognise a key without revealing it
    key_hash: str  # stored, used to look the key up


def generate_api_key() -> GeneratedApiKey:
    alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
    prefix = "".join(secrets.choice(alphabet) for _ in range(8))
    secret = secrets.token_urlsafe(32)  # 256 bits -> 43 url-safe characters
    plaintext = f"{API_KEY_PREFIX}_{prefix}_{secret}"
    return GeneratedApiKey(plaintext=plaintext, prefix=prefix, key_hash=sha256_hex(plaintext))


def parse_api_key(value: str) -> str | None:
    """Return the key's hash if the value is well-formed, else None (cheap pre-check)."""
    if not _API_KEY_RE.fullmatch(value):
        return None
    return sha256_hex(value)
