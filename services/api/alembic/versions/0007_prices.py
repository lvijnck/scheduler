"""prices of activities and bookings"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("activities", sa.Column("price", sa.Float(), nullable=True))
    op.add_column("bookings", sa.Column("price", sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column("bookings", "price")
    op.drop_column("activities", "price")
