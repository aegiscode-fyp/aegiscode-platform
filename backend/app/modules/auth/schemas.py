from typing import Annotated, Literal

from pydantic import EmailStr, Field, StringConstraints

from app.modules.users.schemas import UserOut
from app.shared.schemas import ApiModel, InputModel, ObjectIdStr, Password, PersonName


class SignupIn(InputModel):
    name: PersonName
    email: EmailStr = Field(max_length=254)
    password: Password


class SignupOut(ApiModel):
    """code_sent: enter the emailed code next (no account yet). signed_in: account created
    straight away (only when the server has no email configured)."""

    status: Literal["code_sent", "signed_in"]
    email: str
    expires_in_seconds: int | None = None
    resend_after_seconds: int | None = None
    user: UserOut | None = None


class SignupVerifyIn(InputModel):
    email: EmailStr = Field(max_length=254)
    code: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{6}$")]


class SignupResendIn(InputModel):
    email: EmailStr = Field(max_length=254)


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


class AccountDeleteIn(InputModel):
    confirm_email: str = Field(min_length=1, max_length=254)
    password: str | None = Field(default=None, min_length=1, max_length=128)


class OrgRef(ApiModel):
    id: ObjectIdStr
    name: str


class AccountDeletionPlanOut(ApiModel):
    """What deleting your account would do, shown before you confirm."""

    blocked_by: list[OrgRef]  # you are the only admin and others are members: act first
    deletes: list[OrgRef]  # you are the only member: deleted with everything in it
    leaves: list[OrgRef]
    needs_password: bool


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
