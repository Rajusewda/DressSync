import re

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class AddressCreate(BaseModel):
    label: str = Field(default="Home", max_length=30)
    recipient_name: str = Field(min_length=1, max_length=100)
    phone: str = Field(min_length=7, max_length=20)
    address_line1: str = Field(min_length=1, max_length=255)
    address_line2: str | None = Field(default=None, max_length=255)
    landmark: str | None = Field(default=None, max_length=255)
    city: str = Field(min_length=1, max_length=100)
    state: str = Field(min_length=1, max_length=100)
    postal_code: str = Field(min_length=3, max_length=20)
    country: str = Field(default="India", max_length=100)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    is_default: bool = False

    @field_validator("recipient_name", "address_line1", "city", "state", "postal_code", "phone", mode="before")
    @classmethod
    def strip_text(cls, value):
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_india(self):
        if self.country.strip().lower() == "india" and not re.fullmatch(r"[1-9]\d{5}", self.postal_code):
            raise ValueError("Enter a valid 6-digit Indian PIN code")
        return self


class AddressUpdate(AddressCreate):
    pass


class AddressResponse(AddressCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
