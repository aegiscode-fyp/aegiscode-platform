"""Enumerations shared across modules. Values match the scanner (aegiscode/packages/core)."""

from enum import StrEnum


class Role(StrEnum):
    ADMIN = "admin"
    VIEWER = "viewer"


class Severity(StrEnum):
    INFO = "info"
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"

    @property
    def rank(self) -> int:
        return list(Severity).index(self)


class Engine(StrEnum):
    SAST = "SAST"
    DAST = "DAST"
    IAST = "IAST"


class ScanSource(StrEnum):
    CLI = "cli"
    CI = "ci"
    VSCODE = "vscode"
    MCP = "mcp"


class ScanScope(StrEnum):
    """Whether a scan covered the whole project. Only a full scan can mark findings fixed."""

    FULL = "full"
    PARTIAL = "partial"


class FindingStatus(StrEnum):
    OPEN = "open"
    CONFIRMED = "confirmed"
    DISMISSED = "dismissed"
    FIXED = "fixed"


class ApiKeyStatus(StrEnum):
    ACTIVE = "active"
    REVOKED = "revoked"
