"""membership location"""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("memberships", sa.Column("location_id", sa.Uuid(), nullable=True))
    op.create_index(op.f("ix_memberships_location_id"), "memberships", ["location_id"])
    op.create_foreign_key(
        op.f("fk_memberships_tenant_id_location_id"),
        "memberships",
        "locations",
        ["tenant_id", "location_id"],
        ["tenant_id", "id"],
        ondelete="RESTRICT",
    )
    op.drop_constraint(op.f("uq_memberships_user_id_tenant_id"), "memberships", type_="unique")
    op.create_unique_constraint(
        op.f("uq_memberships_user_id_tenant_id_location_id"),
        "memberships",
        ["user_id", "tenant_id", "location_id"],
        postgresql_nulls_not_distinct=True,
    )
    # Alembic does not compare check constraints, so changes to this one need a migration by hand.
    op.create_check_constraint(
        op.f("ck_memberships_location_id"),
        "memberships",
        "location_id IS NULL OR role IN ('manager', 'staff')",
    )


def downgrade() -> None:
    # Without a location, these would give access to the whole tenant.
    op.execute("DELETE FROM memberships WHERE location_id IS NOT NULL")
    op.drop_column("memberships", "location_id")  # with its index and constraints
    op.create_unique_constraint(
        op.f("uq_memberships_user_id_tenant_id"), "memberships", ["user_id", "tenant_id"]
    )
