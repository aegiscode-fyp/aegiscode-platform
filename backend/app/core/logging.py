"""Logging setup.

``json`` format (the default in production): one JSON object per line with the time, level,
logger, message, the request id and the user/project of the request, ready for a log
collector. ``text`` format is easier to read during development.

Secrets that can appear in URLs (OAuth codes/state) are redacted from uvicorn's access log.
"""

import json
import logging
import re
from datetime import UTC, datetime
from typing import Literal

from app.core.request_context import log_fields

_SENSITIVE_QUERY = re.compile(r"(?i)\b(code|state|token|key|password)=[^&\s]*")


class RedactQueryFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        # uvicorn.access records: args = (client_addr, method, full_path, http_version, status)
        if isinstance(record.args, tuple) and len(record.args) >= 3:
            args = list(record.args)
            if isinstance(args[2], str):
                args[2] = _SENSITIVE_QUERY.sub(r"\1=[redacted]", args[2])
                record.args = tuple(args)
        return True


# Extra fields a log call may attach (access lines); anything else in `extra` is ignored.
_EXTRA_FIELDS = ("request_id", "user_id", "project_id", "method", "route", "status", "duration_ms")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry: dict[str, object] = {
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
            **log_fields(),
        }
        for name in _EXTRA_FIELDS:
            if hasattr(record, name):
                entry[name] = getattr(record, name)
        if record.exc_info:
            entry["exc"] = self.formatException(record.exc_info)
        return json.dumps(entry, ensure_ascii=False, default=str)


class RequestIdFilter(logging.Filter):
    """Adds the request id to text-format lines."""

    def filter(self, record: logging.LogRecord) -> bool:
        if getattr(record, "request_id", None) is None:  # keep an id the caller attached
            record.request_id = log_fields().get("request_id", "-")
        return True


def configure_logging(level: str = "INFO", fmt: Literal["json", "text"] = "text") -> None:
    handler = logging.StreamHandler()
    if fmt == "json":
        handler.setFormatter(JsonFormatter())
    else:
        handler.addFilter(RequestIdFilter())
        handler.setFormatter(
            logging.Formatter("%(asctime)s %(levelname)s %(name)s [%(request_id)s]: %(message)s")
        )
    handler.set_name("aegiscode")
    root = logging.getLogger()
    # Replace only our own handler (create_app may run more than once, e.g. in tests).
    root.handlers[:] = [h for h in root.handlers if h.get_name() != "aegiscode"] + [handler]
    root.setLevel(level)
    logging.getLogger("uvicorn.access").addFilter(RedactQueryFilter())
    # PyMongo logs every command at DEBUG; keep it quiet unless debugging the driver.
    logging.getLogger("pymongo").setLevel(logging.WARNING)
