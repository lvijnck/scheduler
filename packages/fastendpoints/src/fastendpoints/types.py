"""Field types shared by the YAML format and the generated schemas."""

import os
import zoneinfo
from datetime import date
from decimal import Decimal
from typing import Annotated

from cryptography.fernet import Fernet
from pydantic import AfterValidator, AwareDatetime, Field
from sqlalchemy import String, TypeDecorator


def _no_nul(value: str) -> str:
    if "\0" in value:
        raise ValueError("must not contain NUL characters")  # Postgres cannot store them
    return value


TIMEZONES = frozenset(zoneinfo.available_timezones())


def _timezone(value: str) -> str:
    if value not in TIMEZONES:
        raise ValueError("must be an IANA timezone such as Europe/Amsterdam")
    return value


Text = Annotated[str, AfterValidator(_no_nul)]
Timezone = Annotated[str, AfterValidator(_timezone)]
Integer = Annotated[int, Field(ge=-(2**63), le=2**63 - 1)]
Float = Annotated[float, Field(allow_inf_nan=False)]


class Encrypted(TypeDecorator):
    """Text that only the service can read; the database stores it encrypted."""

    impl = String
    cache_ok = True

    def process_bind_param(self, value: str | None, dialect: object) -> str | None:
        return None if value is None else _fernet().encrypt(value.encode()).decode()

    def process_result_value(self, value: str | None, dialect: object) -> str | None:
        return None if value is None else _fernet().decrypt(value).decode()


def _fernet() -> Fernet:
    return Fernet(os.environ["SECRET_FIELDS_KEY"])


PYTHON = {
    "string": Text,
    "integer": Integer,
    "float": Float,
    "decimal": Decimal,
    "boolean": bool,
    "date": date,
    "datetime": AwareDatetime,
    "timezone": Timezone,
}
