"""Logging setup.

Secrets that can appear in URLs (OAuth codes/state) are redacted from access logs.
"""

import logging
import re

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


def configure_logging(level: str = "INFO") -> None:
    logging.basicConfig(
        level=level,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    logging.getLogger("uvicorn.access").addFilter(RedactQueryFilter())
    # PyMongo logs every command at DEBUG; keep it quiet unless debugging the driver.
    logging.getLogger("pymongo").setLevel(logging.WARNING)
