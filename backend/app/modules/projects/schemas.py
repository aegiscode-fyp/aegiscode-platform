from datetime import datetime
from typing import Annotated

from pydantic import StringConstraints

from app.shared.enums import Role, Severity
from app.shared.schemas import ApiModel, InputModel, Name, ObjectIdStr

Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=280)]


class ProjectCreateIn(InputModel):
    name: Name
    description: Description | None = None


class ProjectUpdateIn(InputModel):
    name: Name | None = None
    description: Description | None = None


class ProjectDeleteIn(InputModel):
    """The project's name typed again, so a project is never deleted by a slip."""

    confirm_name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]


class ProjectOut(ApiModel):
    id: ObjectIdStr
    org_id: ObjectIdStr
    name: str
    description: str | None
    created_at: datetime
    last_scan_at: datetime | None
    has_api_key: bool
    my_role: Role
    # Open + confirmed findings by severity; filled in the project list only.
    open_by_severity: dict[Severity, int] | None = None
