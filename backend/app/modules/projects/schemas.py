from datetime import datetime
from typing import Annotated

from pydantic import StringConstraints

from app.shared.enums import Role
from app.shared.schemas import ApiModel, InputModel, Name, ObjectIdStr

Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=280)]


class ProjectCreateIn(InputModel):
    name: Name
    description: Description | None = None


class ProjectUpdateIn(InputModel):
    name: Name | None = None
    description: Description | None = None


class ProjectOut(ApiModel):
    id: ObjectIdStr
    org_id: ObjectIdStr
    name: str
    description: str | None
    created_at: datetime
    last_scan_at: datetime | None
    has_api_key: bool
    my_role: Role
