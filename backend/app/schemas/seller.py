from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator

Audience = Literal["women", "men", "kids", "unisex"]


def _clean_list(values: list[str], max_items: int, max_len: int) -> list[str]:
    cleaned = []
    for v in values:
        v = str(v).strip()
        if v and v not in cleaned:
            cleaned.append(v[:max_len])
    return cleaned[:max_items]


class ProductWrite(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    description: str = Field(min_length=10, max_length=5000)
    category: str = Field(min_length=1, max_length=100)
    subcategory: str | None = Field(default=None, max_length=100)
    brand: str | None = Field(default=None, max_length=100)
    price: float = Field(gt=0, le=1_000_000)
    image_url: str | None = Field(default=None, max_length=2000)
    colors: list[str] = Field(default_factory=list, max_length=20)
    available_sizes: list[str] = Field(default_factory=list, max_length=20)
    material: str | None = Field(default=None, max_length=100)
    occasions: list[str] = Field(default_factory=list, max_length=20)
    audience: Audience | None = None
    stock_quantity: int | None = Field(default=None, ge=0, le=1_000_000)
    is_active: bool = True

    @field_validator("name", "description", "category", "subcategory", "brand", "material", mode="before")
    @classmethod
    def _strip(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("image_url")
    @classmethod
    def _https_url(cls, v):
        if not v:
            return None
        parsed = urlparse(v.strip())
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("image_url must be a valid http(s) URL")
        return v.strip()

    @field_validator("colors", "available_sizes", "occasions")
    @classmethod
    def _lists(cls, v):
        return _clean_list(v, 20, 50)


class SellerStatusUpdate(BaseModel):
    status: Literal["approved", "rejected", "suspended"]
    reason: str | None = Field(default=None, max_length=500)
