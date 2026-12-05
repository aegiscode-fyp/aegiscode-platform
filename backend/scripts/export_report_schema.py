"""Print the JSON Schema of the report JSON export (FR-27) for people who process exports.

Usage: uv run python -m scripts.export_report_schema > ../docs/report-export.schema.json
A test fails when the committed file no longer matches the code.
"""

import json

from app.modules.reports.schemas import ExportDocument


def schema() -> dict[str, object]:
    document = ExportDocument.model_json_schema(by_alias=True, mode="serialization")
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        **document,
    }


def main() -> None:
    print(json.dumps(schema(), indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
