"""booking system"""

import sqlalchemy as sa
import sqlmodel
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

# Two tables use it, so it is created once, separately.
frequency = postgresql.ENUM(
    "once", "daily", "weekly", "monthly", "yearly", name="frequency_enum", create_type=False
)


def upgrade() -> None:
    frequency.create(op.get_bind())
    # First, because the new foreign keys need it.
    op.create_unique_constraint(op.f("uq_locations_tenant_id_id"), "locations", ["tenant_id", "id"])
    op.create_table(
        "activities",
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
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("duration_minutes", sa.BigInteger(), nullable=False),
        sa.Column("name", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_activities_tenant_id"), ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_activities")),
        sa.UniqueConstraint("tenant_id", "id", name=op.f("uq_activities_tenant_id_id")),
    )
    op.create_index(op.f("ix_activities_tenant_id"), "activities", ["tenant_id"], unique=False)
    op.create_index(
        op.f("ix_activities_tenant_id_name"),
        "activities",
        ["tenant_id", "name"],
        unique=True,
        postgresql_where=sa.text("NOT deleted"),
    )
    op.create_table(
        "closing_slots",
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
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("ends_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column("frequency", frequency, nullable=False),
        sa.Column("location_id", sa.Uuid(), nullable=False),
        sa.Column("starts_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "location_id"],
            ["locations.tenant_id", "locations.id"],
            name=op.f("fk_closing_slots_tenant_id_location_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_closing_slots_tenant_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_closing_slots")),
    )
    op.create_index(
        op.f("ix_closing_slots_location_id"), "closing_slots", ["location_id"], unique=False
    )
    op.create_index(
        op.f("ix_closing_slots_tenant_id"), "closing_slots", ["tenant_id"], unique=False
    )
    op.create_table(
        "opening_slots",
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
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("ends_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column("frequency", frequency, nullable=False),
        sa.Column("location_id", sa.Uuid(), nullable=False),
        sa.Column("starts_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "location_id"],
            ["locations.tenant_id", "locations.id"],
            name=op.f("fk_opening_slots_tenant_id_location_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_opening_slots_tenant_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_opening_slots")),
    )
    op.create_index(
        op.f("ix_opening_slots_location_id"), "opening_slots", ["location_id"], unique=False
    )
    op.create_index(
        op.f("ix_opening_slots_tenant_id"), "opening_slots", ["tenant_id"], unique=False
    )
    op.create_table(
        "resources",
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
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("location_id", sa.Uuid(), nullable=False),
        sa.Column("max_capacity", sa.BigInteger(), nullable=False),
        sa.Column("min_capacity", sa.BigInteger(), nullable=False),
        sa.Column("name", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "location_id"],
            ["locations.tenant_id", "locations.id"],
            name=op.f("fk_resources_tenant_id_location_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_resources_tenant_id"), ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_resources")),
        sa.UniqueConstraint("tenant_id", "id", name=op.f("uq_resources_tenant_id_id")),
    )
    op.create_index(op.f("ix_resources_location_id"), "resources", ["location_id"], unique=False)
    op.create_index(
        op.f("ix_resources_location_id_name"),
        "resources",
        ["location_id", "name"],
        unique=True,
        postgresql_where=sa.text("NOT deleted"),
    )
    op.create_index(op.f("ix_resources_tenant_id"), "resources", ["tenant_id"], unique=False)
    op.create_table(
        "activity_resources",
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
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("activity_id", sa.Uuid(), nullable=False),
        sa.Column("resource_id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "activity_id"],
            ["activities.tenant_id", "activities.id"],
            name=op.f("fk_activity_resources_tenant_id_activity_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "resource_id"],
            ["resources.tenant_id", "resources.id"],
            name=op.f("fk_activity_resources_tenant_id_resource_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_activity_resources_tenant_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_activity_resources")),
        sa.UniqueConstraint(
            "activity_id", "resource_id", name=op.f("uq_activity_resources_activity_id_resource_id")
        ),
        sa.UniqueConstraint("tenant_id", "id", name=op.f("uq_activity_resources_tenant_id_id")),
    )
    op.create_index(
        op.f("ix_activity_resources_activity_id"),
        "activity_resources",
        ["activity_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_activity_resources_resource_id"),
        "activity_resources",
        ["resource_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_activity_resources_tenant_id"), "activity_resources", ["tenant_id"], unique=False
    )
    op.create_table(
        "bookings",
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
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("activity_id", sa.Uuid(), nullable=False),
        sa.Column("activity_resource_id", sa.Uuid(), nullable=False),
        sa.Column("email", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("ends_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column("location_id", sa.Uuid(), nullable=False),
        sa.Column("name", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("people", sa.BigInteger(), nullable=False),
        sa.Column("phone", sqlmodel.sql.sqltypes.AutoString(), nullable=True),
        sa.Column("resource_id", sa.Uuid(), nullable=False),
        sa.Column("starts_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "activity_id"],
            ["activities.tenant_id", "activities.id"],
            name=op.f("fk_bookings_tenant_id_activity_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "activity_resource_id"],
            ["activity_resources.tenant_id", "activity_resources.id"],
            name=op.f("fk_bookings_tenant_id_activity_resource_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "location_id"],
            ["locations.tenant_id", "locations.id"],
            name=op.f("fk_bookings_tenant_id_location_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "resource_id"],
            ["resources.tenant_id", "resources.id"],
            name=op.f("fk_bookings_tenant_id_resource_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_bookings_tenant_id"), ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bookings")),
    )
    op.create_index(op.f("ix_bookings_activity_id"), "bookings", ["activity_id"], unique=False)
    op.create_index(
        op.f("ix_bookings_activity_resource_id"), "bookings", ["activity_resource_id"], unique=False
    )
    op.create_index(op.f("ix_bookings_location_id"), "bookings", ["location_id"], unique=False)
    op.create_index(
        op.f("ix_bookings_location_id_ends_at"),
        "bookings",
        ["location_id", "ends_at"],
        unique=False,
    )
    op.create_index(op.f("ix_bookings_resource_id"), "bookings", ["resource_id"], unique=False)
    op.create_index(op.f("ix_bookings_tenant_id"), "bookings", ["tenant_id"], unique=False)
    op.create_index(
        op.f("ix_bookings_tenant_id_starts_at"),
        "bookings",
        ["tenant_id", "starts_at"],
        unique=False,
    )
    op.add_column(
        "countries",
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "locations",
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "memberships",
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "tenants",
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "timezones",
        sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "users", sa.Column("deleted", sa.Boolean(), server_default=sa.text("false"), nullable=False)
    )

    op.add_column(
        "tenants",
        sa.Column("max_days_ahead", sa.BigInteger(), server_default="365", nullable=False),
    )
    op.alter_column("tenants", "max_days_ahead", server_default=None)


def downgrade() -> None:
    op.drop_column("tenants", "max_days_ahead")
    op.drop_column("users", "deleted")
    op.drop_column("timezones", "deleted")
    op.drop_column("tenants", "deleted")
    op.drop_column("memberships", "deleted")
    op.drop_column("locations", "deleted")
    op.drop_column("countries", "deleted")
    op.drop_index(op.f("ix_bookings_tenant_id_starts_at"), table_name="bookings")
    op.drop_index(op.f("ix_bookings_tenant_id"), table_name="bookings")
    op.drop_index(op.f("ix_bookings_resource_id"), table_name="bookings")
    op.drop_index(op.f("ix_bookings_location_id_ends_at"), table_name="bookings")
    op.drop_index(op.f("ix_bookings_location_id"), table_name="bookings")
    op.drop_index(op.f("ix_bookings_activity_resource_id"), table_name="bookings")
    op.drop_index(op.f("ix_bookings_activity_id"), table_name="bookings")
    op.drop_table("bookings")
    op.drop_index(op.f("ix_activity_resources_tenant_id"), table_name="activity_resources")
    op.drop_index(op.f("ix_activity_resources_resource_id"), table_name="activity_resources")
    op.drop_index(op.f("ix_activity_resources_activity_id"), table_name="activity_resources")
    op.drop_table("activity_resources")
    op.drop_index(op.f("ix_resources_tenant_id"), table_name="resources")
    op.drop_index(
        op.f("ix_resources_location_id_name"),
        table_name="resources",
        postgresql_where=sa.text("NOT deleted"),
    )
    op.drop_index(op.f("ix_resources_location_id"), table_name="resources")
    op.drop_table("resources")
    op.drop_index(op.f("ix_opening_slots_tenant_id"), table_name="opening_slots")
    op.drop_index(op.f("ix_opening_slots_location_id"), table_name="opening_slots")
    op.drop_table("opening_slots")
    op.drop_index(op.f("ix_closing_slots_tenant_id"), table_name="closing_slots")
    op.drop_index(op.f("ix_closing_slots_location_id"), table_name="closing_slots")
    op.drop_table("closing_slots")
    frequency.drop(op.get_bind())
    op.drop_index(
        op.f("ix_activities_tenant_id_name"),
        table_name="activities",
        postgresql_where=sa.text("NOT deleted"),
    )
    op.drop_index(op.f("ix_activities_tenant_id"), table_name="activities")
    op.drop_table("activities")
    op.drop_constraint(op.f("uq_locations_tenant_id_id"), "locations", type_="unique")
