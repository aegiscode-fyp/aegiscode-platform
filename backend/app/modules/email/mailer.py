"""Sending email: one small interface, an SMTP implementation and an in-memory one for tests.

Messages are sent from background tasks, after the HTTP response has gone out, so a slow or
failing mail server never slows down or breaks a request (and the response time of "forgot
password" does not reveal whether an account exists).
"""

import logging
import ssl
from dataclasses import dataclass, field
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr
from typing import Protocol

import aiosmtplib
from fastapi import Request

from app.core.config import Settings

logger = logging.getLogger("aegiscode.email")


@dataclass(frozen=True, slots=True)
class OutgoingEmail:
    to: str
    subject: str
    text: str
    html: str
    kind: str  # what the email is for (for logs; never the address or the content)


class Mailer(Protocol):
    async def send(self, email: OutgoingEmail) -> None: ...


def build_message(settings: Settings, email: OutgoingEmail) -> EmailMessage:
    # The default policy rejects CR/LF in header values, so no header can be injected.
    message = EmailMessage()
    message["From"] = settings.mail_from
    message["To"] = email.to
    message["Subject"] = email.subject
    message["Date"] = formatdate(localtime=False)
    domain = parseaddr(settings.mail_from)[1].rpartition("@")[2] or None
    message["Message-ID"] = make_msgid(domain=domain)
    message.set_content(email.text)
    message.add_alternative(email.html, subtype="html")
    return message


class SmtpMailer:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        # System CA store, certificate and hostname checks on (the library default, made explicit).
        self.tls_context = ssl.create_default_context()

    async def send(self, email: OutgoingEmail) -> None:
        s = self.settings
        await aiosmtplib.send(
            build_message(s, email),
            hostname=s.smtp_host,
            port=s.smtp_port,
            username=s.smtp_username or None,
            password=s.smtp_password.get_secret_value() or None,
            use_tls=s.smtp_security == "tls",
            # Required, not opportunistic: the send fails if the server cannot upgrade to TLS.
            start_tls=s.smtp_security == "starttls",
            tls_context=self.tls_context if s.smtp_security != "none" else None,
            timeout=s.smtp_timeout_seconds,
        )


@dataclass
class MemoryMailer:
    """Keeps messages in a list instead of sending them (tests)."""

    outbox: list[OutgoingEmail] = field(default_factory=list)

    async def send(self, email: OutgoingEmail) -> None:
        self.outbox.append(email)


class DisabledMailer:
    async def send(self, email: OutgoingEmail) -> None:
        logger.warning("email not sent (%s): SMTP is not configured", email.kind)


def build_mailer(settings: Settings) -> Mailer:
    if settings.mail_backend == "memory":
        return MemoryMailer()
    if settings.smtp_host:
        return SmtpMailer(settings)
    return DisabledMailer()


def get_mailer(request: Request) -> Mailer:
    mailer: Mailer = request.app.state.mailer
    return mailer


async def deliver(mailer: Mailer, email: OutgoingEmail) -> None:
    """Send and never raise: used from background tasks, where an exception has nowhere to go."""
    try:
        await mailer.send(email)
    except Exception as exc:
        # Only the kind and the error type: never the recipient, the link or the server reply.
        logger.error("email delivery failed (%s): %s", email.kind, type(exc).__name__)
    else:
        logger.info("email sent (%s)", email.kind)
