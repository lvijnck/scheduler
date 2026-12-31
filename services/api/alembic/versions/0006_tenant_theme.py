"""tenant theme"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

theme = postgresql.ENUM("sand", "white", "brown", "navy", name="theme_enum", create_type=False)


def upgrade() -> None:
    theme.create(op.get_bind())
    # The default is only for tenants that already exist.
    op.add_column("tenants", sa.Column("theme", theme, server_default="sand", nullable=False))
    op.alter_column("tenants", "theme", server_default=None)


def downgrade() -> None:
    op.drop_column("tenants", "theme")
    theme.drop(op.get_bind())
