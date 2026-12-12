"""hormonal contraception setting, disturbed temperature flag

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("user_settings") as b:
        b.add_column(
            sa.Column("hormonal_contraception", sa.Boolean(), nullable=False, server_default=sa.false())
        )
    with op.batch_alter_table("day_logs") as b:
        b.add_column(sa.Column("temp_disturbed", sa.Boolean(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("day_logs") as b:
        b.drop_column("temp_disturbed")
    with op.batch_alter_table("user_settings") as b:
        b.drop_column("hormonal_contraception")
