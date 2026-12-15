"""sharing with a partner, partner-only accounts

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("user_settings") as b:
        b.add_column(sa.Column("tracks_cycle", sa.Boolean(), nullable=False, server_default=sa.true()))
    with op.batch_alter_table("notification_log") as b:
        b.alter_column("kind", existing_type=sa.String(32), type_=sa.String(64))
    op.create_table(
        "shares",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("viewer_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True),
        sa.Column("token_hash", sa.String(64), nullable=True, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notify", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.UniqueConstraint("owner_id", "viewer_id", name="uq_share_owner_viewer"),
    )
    op.create_index("ix_shares_owner_id", "shares", ["owner_id"])
    op.create_index("ix_shares_viewer_id", "shares", ["viewer_id"])


def downgrade() -> None:
    op.drop_index("ix_shares_viewer_id", "shares")
    op.drop_index("ix_shares_owner_id", "shares")
    op.drop_table("shares")
    with op.batch_alter_table("notification_log") as b:
        b.alter_column("kind", existing_type=sa.String(64), type_=sa.String(32))
    with op.batch_alter_table("user_settings") as b:
        b.drop_column("tracks_cycle")
