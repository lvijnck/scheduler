"""Field types shared by the YAML format and the generated schemas."""

import zoneinfo
from datetime import date, time
from decimal import Decimal
from typing import Annotated

from pydantic import AfterValidator, AwareDatetime, Field


def _no_nul(value: str) -> str:
    if "\0" in value:
        raise ValueError("must not contain NUL characters")  # Postgres cannot store them
    return value


TIMEZONES = frozenset(zoneinfo.available_timezones())


def _timezone(value: str) -> str:
    if value not in TIMEZONES:
        raise ValueError("must be an IANA timezone such as Europe/Amsterdam")
    return value


def _no_offset(value: time) -> time:
    if value.tzinfo is not None:
        raise ValueError("must not have a UTC offset")  # it has no meaning without a date
    return value


Text = Annotated[str, AfterValidator(_no_nul)]
Timezone = Annotated[str, AfterValidator(_timezone)]
Time = Annotated[time, AfterValidator(_no_offset)]
Integer = Annotated[int, Field(ge=-(2**63), le=2**63 - 1)]
Float = Annotated[float, Field(allow_inf_nan=False)]

PYTHON = {
    "string": Text,
    "integer": Integer,
    "float": Float,
    "decimal": Decimal,
    "boolean": bool,
    "date": date,
    "datetime": AwareDatetime,
    "time": Time,
    "timezone": Timezone,
}
