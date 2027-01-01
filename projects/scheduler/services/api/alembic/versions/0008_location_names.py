"""LASER3000 locations without the company in their name"""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Skips a location if the company already has one with the short name, because names are unique.
    op.execute("""
        UPDATE locations SET name = replace(locations.name, 'LASER3000 ', '')
        FROM tenants
        WHERE tenants.id = locations.tenant_id
            AND tenants.name = 'LASER3000'
            AND locations.name IN ('LASER3000 Hasselt', 'LASER3000 Leuven')
            AND NOT EXISTS (
                SELECT FROM locations AS other
                WHERE other.tenant_id = locations.tenant_id
                    AND other.name = replace(locations.name, 'LASER3000 ', '')
            )
    """)


def downgrade() -> None:
    # The names stay short: the old ones cannot be told apart from names that were always short.
    pass
