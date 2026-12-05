from datetime import datetime

from beanie import Document, PydanticObjectId
from pydantic import Field
from pymongo import IndexModel

from app.shared.time import utcnow


class Project(Document):
    org_id: PydanticObjectId
    name: str
    name_key: str  # lower-cased name, makes names unique per organization ignoring case
    description: str | None = None
    created_by: PydanticObjectId
    created_at: datetime = Field(default_factory=utcnow)
    last_scan_at: datetime | None = None

    class Settings:
        name = "projects"
        indexes = [  # noqa: RUF012 - Beanie reads this class attribute
            IndexModel(
                [("org_id", 1), ("name_key", 1)], unique=True, name="org_project_name_unique"
            ),
        ]
