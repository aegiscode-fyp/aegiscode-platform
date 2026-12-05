"""Print the API's OpenAPI document (used by the frontend to generate its TypeScript types).

Usage: uv run python -m scripts.export_openapi > ../frontend/openapi.json
No database is needed; placeholder settings are used.
"""

import json
import secrets
import sys

from pydantic import SecretStr

from app.core.config import Settings
from app.main import create_app


def main() -> None:
    settings = Settings(
        mongo_uri=SecretStr("mongodb://127.0.0.1:1/unused"),
        jwt_secret=SecretStr(secrets.token_urlsafe(48)),
        app_env="development",
    )
    json.dump(create_app(settings).openapi(), sys.stdout, indent=1)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
