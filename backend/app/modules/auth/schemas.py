from typing import Annotated

from pydantic import EmailStr, Field, StringConstraints

from app.modules.users.schemas import UserOut
from app.shared.schemas import ApiModel, InputModel, Password, PersonName


class SignupIn(InputModel):
    name: PersonName
    email: EmailStr = Field(max_length=254)
    password: Password


class LoginIn(InputModel):
    email: EmailStr = Field(max_length=254)
    # No minimum on login: old/short passwords simply fail verification.
    password: str = Field(min_length=1, max_length=128)


class PasswordChangeIn(InputModel):
    current_password: str | None = Field(default=None, min_length=1, max_length=128)
    new_password: Password


# The random part of an emailed link: base64url, 43 characters for 32 bytes.
LinkToken = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{20,128}$")]


class TokenIn(InputModel):
    token: LinkToken


class ForgotPasswordIn(InputModel):
    email: EmailStr = Field(max_length=254)


class ResetPasswordIn(InputModel):
    token: LinkToken
    new_password: Password


class ProfileUpdateIn(InputModel):
    name: PersonName


class AuthOut(ApiModel):
    user: UserOut


class CsrfOut(ApiModel):
    csrf_token: str


class ProvidersOut(ApiModel):
    password: bool = True
    google: bool
    github: bool
    email: bool  # email links (verification, password reset, invitations) can be sent


class OAuthLinkOut(ApiModel):
    url: str  # the provider's authorization page; the browser navigates there
