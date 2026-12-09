"""The emails the platform sends, each as plain text plus a simple HTML version.

Names of people and organizations are chosen by users, so every value is HTML-escaped before
it goes into the HTML part. Links are built only from FRONTEND_ORIGIN (configuration), never
from the request's Host header, so nobody can make the platform email a link to their own site.
The secret token travels in the URL fragment (#token=...): browsers never send the fragment to
any server, so it does not end up in access logs, proxies or Referer headers.
"""

from html import escape

from app.core.config import Settings
from app.modules.email.mailer import OutgoingEmail
from app.shared.enums import Role

# "Aegis Midnight" brand colours (frontend docs/brand.md).
_BRAND = "#2c62d7"
_BRAND_DEEP = "#1e41a8"
_LOGO_PATH = "/brand/email-logo.png"


def _brand_header(settings: Settings, *, size: int = 16) -> str:
    """The mark (a PNG: mail clients strip SVG) and the name. Mail that blocks images still
    shows the name."""
    src = escape(f"{settings.frontend_origin}{_LOGO_PATH}", quote=True)
    return (
        f'<img src="{src}" width="28" height="28" alt="" '
        'style="display:inline-block;vertical-align:middle;border:0;border-radius:7px">'
        f'<span style="display:inline-block;vertical-align:middle;margin-left:10px;'
        f'font-weight:700;font-size:{size}px;color:#0f172a">AegisCode</span>'
    )


def token_link(settings: Settings, path: str, token: str) -> str:
    return f"{settings.frontend_origin}{path}#token={token}"


def _layout(
    settings: Settings,
    *,
    heading: str,
    paragraphs: list[str],
    button: tuple[str, str] | None,
    footer: str,
) -> str:
    """paragraphs, heading and footer must already be escaped."""
    body = "".join(
        f'<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155">{p}</p>'
        for p in paragraphs
    )
    if button is not None:
        label, url = button
        body += (
            '<p style="margin:24px 0"><a href="'
            + escape(url, quote=True)
            + f'" style="display:inline-block;background:{_BRAND};color:#ffffff;font-weight:600;'
            'text-decoration:none;padding:12px 20px;border-radius:8px;font-size:15px">'
            + escape(label)
            + "</a></p>"
            '<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#64748b">'
            "If the button does not work, copy this address into your browser:<br>"
            f'<span style="word-break:break-all;color:#0f172a">{escape(url)}</span></p>'
        )
    return (
        '<!doctype html><html><body style="margin:0;padding:0;background:#f1f5f9">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        'style="background:#f1f5f9;padding:32px 12px"><tr><td align="center">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        'style="max-width:520px;background:#ffffff;border-radius:12px;padding:32px;'
        'font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">'
        f'<tr><td><p style="margin:0 0 24px">{_brand_header(settings)}</p>'
        f'<h1 style="margin:0 0 16px;font-size:20px;color:#0f172a">{heading}</h1>'
        f"{body}"
        '<hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0">'
        f'<p style="margin:0;font-size:12px;line-height:1.6;color:#94a3b8">{footer}</p>'
        "</td></tr></table></td></tr></table></body></html>"
    )


def verify_email(
    settings: Settings, *, to: str, name: str, token: str, ttl_hours: int
) -> OutgoingEmail:
    link = token_link(settings, "/verify-email", token)
    text = (
        f"Hi {name},\n\n"
        "Confirm that this is your email address for AegisCode by opening this link:\n\n"
        f"{link}\n\n"
        f"The link works once and expires in {ttl_hours} hours.\n\n"
        "If you did not create an AegisCode account, ignore this email: nothing happens "
        "unless the link is opened.\n"
    )
    html = _layout(
        settings,
        heading="Confirm your email address",
        paragraphs=[
            f"Hi {escape(name)},",
            "Confirm that this is your email address for AegisCode.",
        ],
        button=("Confirm email address", link),
        footer=(
            f"The link works once and expires in {ttl_hours} hours. If you did not create an "
            "AegisCode account, ignore this email: nothing happens unless the link is opened."
        ),
    )
    return OutgoingEmail(
        to=to, subject="Confirm your email for AegisCode", text=text, html=html, kind="verify_email"
    )


def signup_code(
    settings: Settings, *, to: str, name: str, code: str, ttl_minutes: int
) -> OutgoingEmail:
    text = (
        f"Hi {name},\n\n"
        f"Your AegisCode verification code is: {code}\n\n"
        "Enter it on the sign-up page to create your account. "
        f"It expires in {ttl_minutes} minutes.\n\n"
        "If you did not try to create an AegisCode account, ignore this email: "
        "no account is made without this code.\n"
    )
    digits = escape(code)
    html = _layout(
        settings,
        heading="Confirm your email address",
        paragraphs=[
            f"Hi {escape(name)},",
            "Enter this code on the sign-up page to create your AegisCode account:",
            '<span style="display:inline-block;font-family:SFMono-Regular,Menlo,Consolas,'
            "monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#0f172a;"
            'background:#f1f5f9;border-radius:8px;padding:12px 20px">'
            f"{digits}</span>",
        ],
        button=None,
        footer=(
            f"The code expires in {ttl_minutes} minutes. If you did not try to create an "
            "AegisCode account, ignore this email: no account is made without this code."
        ),
    )
    return OutgoingEmail(
        to=to,
        subject=f"{code} is your AegisCode verification code",
        text=text,
        html=html,
        kind="signup_code",
    )


def password_reset(
    settings: Settings, *, to: str, name: str, token: str, ttl_minutes: int, has_password: bool
) -> OutgoingEmail:
    link = token_link(settings, "/reset-password", token)
    action = "reset your password" if has_password else "set a password"
    text = (
        f"Hi {name},\n\n"
        f"Someone asked to {action} for the AegisCode account of this email address. "
        "To choose a new password, open this link:\n\n"
        f"{link}\n\n"
        f"The link works once and expires in {ttl_minutes} minutes.\n\n"
        "If this was not you, ignore this email: your password stays the same.\n"
    )
    html = _layout(
        settings,
        heading="Reset your password" if has_password else "Set a password",
        paragraphs=[
            f"Hi {escape(name)},",
            f"Someone asked to {action} for the AegisCode account of this email address.",
        ],
        button=("Choose a new password", link),
        footer=(
            f"The link works once and expires in {ttl_minutes} minutes. If this was not you, "
            "ignore this email: your password stays the same."
        ),
    )
    return OutgoingEmail(
        to=to, subject="Reset your AegisCode password", text=text, html=html, kind="password_reset"
    )


def password_changed(settings: Settings, *, to: str, name: str) -> OutgoingEmail:
    link = f"{settings.frontend_origin}/forgot-password"
    text = (
        f"Hi {name},\n\n"
        "The password of your AegisCode account was just changed, and every other signed-in "
        "browser was signed out.\n\n"
        "If this was not you, reset your password now:\n\n"
        f"{link}\n"
    )
    html = _layout(
        settings,
        heading="Your password was changed",
        paragraphs=[
            f"Hi {escape(name)},",
            "The password of your AegisCode account was just changed, and every other "
            "signed-in browser was signed out.",
            "If this was not you, reset your password now.",
        ],
        button=("Reset password", link),
        footer="You get this email whenever the password of your account changes.",
    )
    return OutgoingEmail(
        to=to,
        subject="Your AegisCode password was changed",
        text=text,
        html=html,
        kind="password_changed",
    )


def account_deleted(settings: Settings, *, to: str, name: str) -> OutgoingEmail:
    text = (
        f"Hi {name},\n\n"
        "Your AegisCode account and the data only you had access to were permanently deleted, "
        "as you asked. You were signed out everywhere.\n\n"
        "If this was not you, reply to this email at once.\n"
    )
    html = _layout(
        settings,
        heading="Your account was deleted",
        paragraphs=[
            f"Hi {escape(name)},",
            "Your AegisCode account and the data only you had access to were permanently "
            "deleted, as you asked. You were signed out everywhere.",
        ],
        button=None,
        footer="If this was not you, reply to this email at once.",
    )
    return OutgoingEmail(
        to=to,
        subject="Your AegisCode account was deleted",
        text=text,
        html=html,
        kind="account_deleted",
    )


def _initials(name: str) -> str:
    letters = "".join(word[0] for word in name.split()[:2] if word).upper()
    return letters or "?"


def _avatar_cell(label: str, *, square: bool, color: str) -> str:
    radius = "14px" if square else "50%"
    return (
        '<td style="padding:0 6px"><div style="width:56px;height:56px;line-height:56px;'
        f"border-radius:{radius};background:{color};color:#ffffff;font-weight:700;"
        f'font-size:20px;text-align:center">{escape(label)}</div></td>'
    )


def invitation(
    settings: Settings,
    *,
    to: str,
    inviter_name: str,
    org_name: str,
    role: Role,
    token: str,
    ttl_days: int,
) -> OutgoingEmail:
    """Laid out like GitHub's collaborator invitation: who, where, one button, expiry, note."""
    link = token_link(settings, "/invite", token)
    if role == Role.ADMIN:
        role_text = "an admin"
        can = "manage its projects, scanner keys and members"
    else:
        role_text = "a viewer"
        can = "see its projects, findings and reports"
    text = (
        f"{inviter_name} has invited you to join the {org_name} organization on AegisCode "
        f"as {role_text}.\n\n"
        f"As {role_text} you can {can}. You can accept or decline the invitation here:\n\n"
        f"{link}\n\n"
        f"This invitation will expire in {ttl_days} days.\n\n"
        f"Note: this invitation was intended for {to}. If you were not expecting it, you can "
        "ignore this email.\n"
    )
    inviter, org = escape(inviter_name), escape(org_name)
    avatars = (
        '<table role="presentation" cellpadding="0" cellspacing="0" align="center" '
        'style="margin:0 auto 24px"><tr>'
        + _avatar_cell(_initials(inviter_name), square=False, color=_BRAND_DEEP)
        + '<td style="padding:0 4px;font-size:22px;color:#94a3b8;font-weight:300">+</td>'
        + _avatar_cell(_initials(org_name), square=True, color=_BRAND)
        + "</tr></table>"
    )
    html = (
        '<!doctype html><html><body style="margin:0;padding:0;background:#f1f5f9">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        'style="background:#f1f5f9;padding:32px 12px"><tr><td align="center">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        'style="max-width:560px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,'
        'sans-serif"><tr><td align="center" style="padding:0 0 20px">'
        f"{_brand_header(settings, size=18)}</td></tr>"
        '<tr><td style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;'
        'padding:36px 32px;text-align:center">'
        f"{avatars}"
        '<h1 style="margin:0 0 16px;font-size:20px;line-height:1.4;font-weight:400;'
        f'color:#0f172a"><strong>{inviter}</strong> has invited you to join the '
        f"<strong>{org}</strong> organization</h1>"
        '<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#475569">'
        f"You are invited as {role_text}: you can {escape(can)}. "
        "You can accept or decline this invitation.</p>"
        f'<a href="{escape(link, quote=True)}" style="display:inline-block;background:{_BRAND};'
        "color:#ffffff;font-weight:600;text-decoration:none;padding:12px 28px;"
        'border-radius:8px;font-size:15px">View invitation</a>'
        '<p style="margin:24px 0 0;font-size:13px;color:#64748b">'
        f"This invitation will expire in {ttl_days} days.</p>"
        "</td></tr>"
        '<tr><td style="padding:20px 8px 0;font-size:12px;line-height:1.6;color:#94a3b8;'
        'text-align:center">'
        f"<strong>Note:</strong> this invitation was intended for "
        f'<span style="color:#475569">{escape(to)}</span>. If you were not expecting it, you '
        "can ignore this email.<br>Button not working? Copy this link into your browser:<br>"
        f'<span style="word-break:break-all;color:#475569">{escape(link)}</span>'
        "</td></tr></table></td></tr></table></body></html>"
    )
    # Names chosen by users never go into the subject line: nobody can make AegisCode send
    # a subject such as "Security alert: verify your account" (phishing, spam filters).
    return OutgoingEmail(
        to=to,
        subject="You have been invited to join an organization on AegisCode",
        text=text,
        html=html,
        kind="invitation",
    )
