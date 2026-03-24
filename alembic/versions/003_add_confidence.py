"""Add confidence column to messages

Revision ID: 003_confidence
Revises: 002_verification_score
Create Date: 2026-03-24 00:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "003_confidence"
down_revision: str | None = "002_verification_score"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "messages",
        sa.Column("confidence", sa.String(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("messages", "confidence")
