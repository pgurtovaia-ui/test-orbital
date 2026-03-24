"""Add verification_score column to messages

Revision ID: 002_verification_score
Revises: 001_initial
Create Date: 2026-03-24 00:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "002_verification_score"
down_revision: str | None = "001_initial"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "messages",
        sa.Column("verification_score", sa.Float(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("messages", "verification_score")
