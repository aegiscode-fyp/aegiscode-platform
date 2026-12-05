"""Base classes for API schemas (DTOs).

* ``ApiModel``    - responses: camelCase JSON, built from documents via ``model_validate``.
* ``InputModel``  - request bodies: camelCase, unknown fields rejected, strings trimmed.
  Rejecting unknown fields and typing every field means a request can never smuggle a
  MongoDB operator such as ``{"$ne": null}`` into a query (NoSQL injection).
"""

from typing import Annotated

from beanie import PydanticObjectId
from pydantic import BaseModel, ConfigDict, PlainSerializer, StringConstraints
from pydantic.alias_generators import to_camel

# ObjectIds leave the API as plain strings.
ObjectIdStr = Annotated[PydanticObjectId, PlainSerializer(str, return_type=str)]

# Reusable constrained strings.
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
PersonName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Password = Annotated[str, StringConstraints(min_length=12, max_length=128)]


class ApiModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
        serialize_by_alias=True,
    )


class InputModel(ApiModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Page[T](ApiModel):
    items: list[T]
    total: int
    page: int
    page_size: int


class MessageResponse(ApiModel):
    message: str
