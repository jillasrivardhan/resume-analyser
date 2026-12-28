"""Add safe, provider-neutral AI usage records.

Revision ID: 0005_ai_usage_records
Revises: 0004_provider_credentials
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect


revision = "0005_ai_usage_records"
down_revision = "0004_provider_credentials"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    tables = set(inspect(bind).get_table_names())
    if "ai_usage_records" not in tables:
        op.create_table(
            "ai_usage_records",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("provider", sa.String(length=32), nullable=False, server_default="gemini"),
            sa.Column("feature", sa.String(length=64), nullable=False),
            sa.Column("model_identifier", sa.String(length=128), nullable=False, server_default=""),
            sa.Column("success", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("error_code", sa.String(length=64), nullable=False, server_default=""),
            sa.Column("input_tokens", sa.Integer(), nullable=True),
            sa.Column("output_tokens", sa.Integer(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
    indexes = {item["name"] for item in inspect(bind).get_indexes("ai_usage_records")}
    if "ix_ai_usage_records_user_id" not in indexes:
        op.create_index("ix_ai_usage_records_user_id", "ai_usage_records", ["user_id"])
    if "ix_ai_usage_records_provider" not in indexes:
        op.create_index("ix_ai_usage_records_provider", "ai_usage_records", ["provider"])
    if "ix_ai_usage_records_feature" not in indexes:
        op.create_index("ix_ai_usage_records_feature", "ai_usage_records", ["feature"])


def downgrade() -> None:
    bind = op.get_bind()
    tables = set(inspect(bind).get_table_names())
    if "ai_usage_records" not in tables:
        return
    indexes = {item["name"] for item in inspect(bind).get_indexes("ai_usage_records")}
    for name in ("ix_ai_usage_records_feature", "ix_ai_usage_records_provider", "ix_ai_usage_records_user_id"):
        if name in indexes:
            op.drop_index(name, table_name="ai_usage_records")
    op.drop_table("ai_usage_records")
