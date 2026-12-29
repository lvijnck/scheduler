"""timezones"""

import uuid

import sqlalchemy as sa
import sqlmodel
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

# The timezones of the 27 EU countries, from the IANA database. Add others in a new migration.
TIMEZONES = [
    "Africa/Ceuta",
    "Asia/Famagusta",
    "Asia/Nicosia",
    "Atlantic/Azores",
    "Atlantic/Canary",
    "Atlantic/Madeira",
    "Europe/Amsterdam",
    "Europe/Athens",
    "Europe/Berlin",
    "Europe/Bratislava",
    "Europe/Brussels",
    "Europe/Bucharest",
    "Europe/Budapest",
    "Europe/Busingen",
    "Europe/Copenhagen",
    "Europe/Dublin",
    "Europe/Helsinki",
    "Europe/Lisbon",
    "Europe/Ljubljana",
    "Europe/Luxembourg",
    "Europe/Madrid",
    "Europe/Malta",
    "Europe/Paris",
    "Europe/Prague",
    "Europe/Riga",
    "Europe/Rome",
    "Europe/Sofia",
    "Europe/Stockholm",
    "Europe/Tallinn",
    "Europe/Vienna",
    "Europe/Vilnius",
    "Europe/Warsaw",
    "Europe/Zagreb",
]


def timezone_id(name: str) -> uuid.UUID:
    """The same id in every environment."""
    return uuid.uuid5(uuid.NAMESPACE_URL, f"iana-tz:{name}")


def upgrade() -> None:
    timezones = op.create_table(
        "timezones",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sqlmodel.sql.sqltypes.UTCDateTime(),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "last_updated_at",
            sqlmodel.sql.sqltypes.UTCDateTime(),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("name", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_timezones")),
        sa.UniqueConstraint("name", name=op.f("uq_timezones_name")),
    )
    op.bulk_insert(timezones, [{"id": timezone_id(name), "name": name} for name in TIMEZONES])

    op.add_column("locations", sa.Column("timezone_id", sa.Uuid(), nullable=True))
    op.execute("UPDATE locations SET timezone_id = t.id FROM timezones t WHERE t.name = timezone")
    op.alter_column("locations", "timezone_id", nullable=False)
    op.drop_column("locations", "timezone")
    op.create_index(op.f("ix_locations_timezone_id"), "locations", ["timezone_id"])
    op.create_foreign_key(
        op.f("fk_locations_timezone_id"),
        "locations",
        "timezones",
        ["timezone_id"],
        ["id"],
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    op.add_column("locations", sa.Column("timezone", sqlmodel.sql.sqltypes.AutoString()))
    op.execute("UPDATE locations SET timezone = t.name FROM timezones t WHERE t.id = timezone_id")
    op.alter_column("locations", "timezone", nullable=False)
    op.drop_column("locations", "timezone_id")
    op.drop_table("timezones")
