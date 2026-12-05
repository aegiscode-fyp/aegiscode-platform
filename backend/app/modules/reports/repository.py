"""MongoDB aggregations behind the dashboard charts. Every query is scoped to one project."""

from datetime import datetime
from typing import Any

from beanie import PydanticObjectId
from beanie.odm.enums import SortDirection

from app.modules.findings.models import Finding
from app.modules.reports.models import PostureSnapshot
from app.modules.reports.snapshots import ACTIVE

ASC, DESC = SortDirection.ASCENDING, SortDirection.DESCENDING
_ACTIVE_MATCH = {"status": {"$in": ACTIVE}}


async def _aggregate(collection: Any, pipeline: list[dict[str, Any]]) -> list[dict[str, Any]]:
    cursor = await collection.aggregate(pipeline)
    return [row async for row in cursor]


class ReportRepository:
    async def summary_facets(
        self, project_id: PydanticObjectId, fixed_since: datetime
    ) -> dict[str, Any]:
        rows = await _aggregate(
            Finding.get_pymongo_collection(),
            [
                {"$match": {"project_id": project_id}},
                {
                    "$facet": {
                        "total": [{"$count": "n"}],
                        "status": [{"$group": {"_id": "$status", "n": {"$sum": 1}}}],
                        "severity": [
                            {"$match": _ACTIVE_MATCH},
                            {"$group": {"_id": "$severity", "n": {"$sum": 1}}},
                        ],
                        "engines": [
                            {"$match": _ACTIVE_MATCH},
                            {"$unwind": "$reporting_engines"},
                            {"$group": {"_id": "$reporting_engines", "n": {"$sum": 1}}},
                        ],
                        "top_types": [
                            {"$match": _ACTIVE_MATCH},
                            {"$group": {"_id": "$vulnerability_type", "n": {"$sum": 1}}},
                            {"$sort": {"n": -1, "_id": 1}},
                            {"$limit": 5},
                        ],
                        # Fixed findings whose latest status change (to fixed) is recent.
                        "fixed_recent": [
                            {"$match": {"status": "fixed"}},
                            {"$project": {"at": {"$last": "$status_history.changed_at"}}},
                            {"$match": {"at": {"$gte": fixed_since}}},
                            {"$count": "n"},
                        ],
                    }
                },
            ],
        )
        return rows[0] if rows else {}

    async def compliance_facets(self, project_id: PydanticObjectId, field: str) -> dict[str, Any]:
        """`field` is "owasp_category" (2021) or "owasp_category_2025": never user input."""
        assert field in {"owasp_category", "owasp_category_2025"}  # noqa: S101
        rows = await _aggregate(
            Finding.get_pymongo_collection(),
            [
                {"$match": {"project_id": project_id, **_ACTIVE_MATCH}},
                {
                    "$facet": {
                        "total": [{"$count": "n"}],
                        "categories": [
                            {
                                "$group": {
                                    "_id": f"${field}",
                                    "n": {"$sum": 1},
                                    "rank": {"$max": "$severity_rank"},
                                }
                            }
                        ],
                        "cwes": [
                            {"$match": {"cwe": {"$type": "string"}}},
                            {
                                "$group": {
                                    "_id": {"cwe": "$cwe", "category": f"${field}"},
                                    "n": {"$sum": 1},
                                    "rank": {"$max": "$severity_rank"},
                                }
                            },
                            {"$sort": {"n": -1, "rank": -1, "_id.cwe": 1}},
                            {"$limit": 200},
                        ],
                        "without_cwe": [
                            {"$match": {"cwe": {"$not": {"$type": "string"}}}},
                            {"$count": "n"},
                        ],
                    }
                },
            ],
        )
        return rows[0] if rows else {}

    async def last_snapshot_before(
        self, project_id: PydanticObjectId, before: datetime
    ) -> PostureSnapshot | None:
        return (
            await PostureSnapshot.find({"project_id": project_id, "at": {"$lt": before}})
            .sort([("at", DESC)])
            .first_or_none()
        )

    async def first_snapshot_at(self, project_id: PydanticObjectId) -> datetime | None:
        first = (
            await PostureSnapshot.find({"project_id": project_id})
            .sort([("at", ASC)])
            .first_or_none()
        )
        return first.at if first else None

    async def daily_buckets(
        self, project_id: PydanticObjectId, since: datetime
    ) -> list[dict[str, Any]]:
        return await _aggregate(
            PostureSnapshot.get_pymongo_collection(),
            [
                {"$match": {"project_id": project_id, "at": {"$gte": since}}},
                {"$sort": {"at": 1, "_id": 1}},
                {
                    "$group": {
                        "_id": {"$dateTrunc": {"date": "$at", "unit": "day", "timezone": "UTC"}},
                        "open": {"$last": "$open_by_severity"},
                        "new": {"$sum": "$new"},
                        "fixed": {"$sum": "$fixed"},
                        "reopened": {"$sum": "$reopened"},
                    }
                },
                {"$sort": {"_id": 1}},
            ],
        )

    async def scan_snapshots(
        self, project_id: PydanticObjectId, since: datetime | None, limit: int
    ) -> list[PostureSnapshot]:
        query: dict[str, Any] = {"project_id": project_id, "cause": "scan"}
        if since is not None:
            query["at"] = {"$gte": since}
        newest = await PostureSnapshot.find(query).sort([("at", DESC)]).limit(limit).to_list()
        return list(reversed(newest))
