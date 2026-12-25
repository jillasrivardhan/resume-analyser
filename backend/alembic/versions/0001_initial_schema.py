"""Initial ResumeForge schema baseline.

Revision ID: 0001_initial_schema
Revises:
"""
from alembic import op

from app.core.db import Base
from app.models import database  # noqa: F401

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)


def downgrade() -> None:
    # Preserve existing data: this baseline migration does not destroy application tables.
    pass
