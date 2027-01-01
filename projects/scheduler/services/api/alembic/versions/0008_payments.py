"""payments, and the status of a booking"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

STATUS = postgresql.ENUM("held", "confirmed", "cancelled", "expired", name="status_enum")
PROVIDER = postgresql.ENUM("mollie", name="provider_enum")
PAYMENT_STATUS = postgresql.ENUM(
    "open", "pending", "paid", "failed", "canceled", "expired", name="payment_status_enum"
)


def new(enum: postgresql.ENUM) -> postgresql.ENUM:
    """The type for a column, without creating it again."""
    return postgresql.ENUM(name=enum.name, create_type=False)


def automatic() -> list[sa.Column]:
    """The columns that every table has."""
    now = {"type_": sa.DateTime(timezone=True), "server_default": sa.func.now()}
    return [
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("created_at", **now, nullable=False),
        sa.Column("last_updated_at", **now, nullable=False),
        sa.Column("deleted", sa.Boolean(), server_default=sa.false(), nullable=False),
    ]


def upgrade() -> None:
    for enum in (STATUS, PROVIDER, PAYMENT_STATUS):
        enum.create(op.get_bind())
    op.add_column(
        "tenants",
        sa.Column("can_receive_payments", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.alter_column("tenants", "can_receive_payments", server_default=None)

    # Everything that was booked until now is final.
    op.add_column(
        "bookings",
        sa.Column("status", new(STATUS), server_default="confirmed", nullable=False),
    )
    op.alter_column("bookings", "status", server_default=None)
    op.add_column("bookings", sa.Column("held_until", sa.DateTime(timezone=True)))
    op.alter_column("bookings", "name", nullable=True)
    op.alter_column("bookings", "email", nullable=True)
    op.alter_column("bookings", "activity_resource_id", nullable=True)
    op.create_unique_constraint("uq_bookings_tenant_id_id", "bookings", ["tenant_id", "id"])

    op.create_table(
        "payment_connections",
        *automatic(),
        sa.Column(
            "tenant_id", sa.Uuid(), sa.ForeignKey("tenants.id", ondelete="RESTRICT"), nullable=False
        ),
        sa.Column("provider", new(PROVIDER), nullable=False),
        sa.Column("code", sa.String(), nullable=False),
        sa.Column("account_id", sa.String(), nullable=False),
        sa.Column("account_name", sa.String(), nullable=False),
        sa.Column("profile_id", sa.String()),
        sa.Column("broken", sa.Boolean(), nullable=False),
        sa.Column("refresh_token", sa.String(), nullable=False),
        sa.Column("access_token", sa.String(), nullable=False),
        sa.Column("access_token_expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(None, "payment_connections", ["tenant_id"], unique=True)

    op.create_table(
        "payments",
        *automatic(),
        sa.Column(
            "tenant_id", sa.Uuid(), sa.ForeignKey("tenants.id", ondelete="RESTRICT"), nullable=False
        ),
        sa.Column("booking_id", sa.Uuid(), nullable=False),
        sa.Column("provider", new(PROVIDER), nullable=False),
        sa.Column("provider_payment_id", sa.String(), nullable=False),
        sa.Column("amount_cents", sa.BigInteger(), nullable=False),
        sa.Column("payment_status", new(PAYMENT_STATUS), nullable=False),
        sa.Column("checkout_url", sa.String(), nullable=False),
        sa.Column("lost_booking", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "booking_id"],
            ["bookings.tenant_id", "bookings.id"],
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("provider", "provider_payment_id"),
    )
    op.create_index(None, "payments", ["tenant_id"])
    op.create_index(None, "payments", ["booking_id"], unique=True)


def downgrade() -> None:
    op.drop_table("payments")
    op.drop_table("payment_connections")
    op.drop_constraint("uq_bookings_tenant_id_id", "bookings")
    # Before this version, only final bookings existed.
    op.execute("DELETE FROM bookings WHERE status <> 'confirmed'")
    op.alter_column("bookings", "activity_resource_id", nullable=False)
    op.alter_column("bookings", "email", nullable=False)
    op.alter_column("bookings", "name", nullable=False)
    op.drop_column("bookings", "held_until")
    op.drop_column("bookings", "status")
    op.drop_column("tenants", "can_receive_payments")
    for enum in (PAYMENT_STATUS, PROVIDER, STATUS):
        enum.drop(op.get_bind())
