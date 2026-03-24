"""Add fact_check_warnings column to messages

Revision ID: 004_fact_check_warnings
Revises: 003_confidence
Create Date: 2026-03-24 00:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "004_fact_check_warnings"
down_revision: str | None = "003_confidence"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "messages",
        sa.Column("fact_check_warnings", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("messages", "fact_check_warnings")
