"""Add user-owned AI provider credentials.

Revision ID: 0004_provider_credentials
Revises: 0003_user_profile_and_otp
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect


revision = "0004_provider_credentials"
down_revision = "0003_user_profile_and_otp"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    tables = set(inspect(bind).get_table_names())
    if "provider_credentials" not in tables:
        op.create_table(
            "provider_credentials",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("provider", sa.String(length=32), nullable=False),
            sa.Column("encrypted_api_key", sa.Text(), nullable=False),
            sa.Column("encryption_key_version", sa.String(length=16), nullable=False, server_default="gcm:v1"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("last_validation_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("user_id", "provider", name="uq_provider_credentials_user_provider"),
        )
    indexes = {item["name"] for item in inspect(bind).get_indexes("provider_credentials")}
    if "ix_provider_credentials_user_id" not in indexes:
        op.create_index("ix_provider_credentials_user_id", "provider_credentials", "user_id")
    if "ix_provider_credentials_provider" not in indexes:
        op.create_index("ix_provider_credentials_provider", "provider_credentials", "provider")


def downgrade() -> None:
    bind = op.get_bind()
    tables = set(inspect(bind).get_table_names())
    if "provider_credentials" not in tables:
        return
    indexes = {item["name"] for item in inspect(bind).get_indexes("provider_credentials")}
    if "ix_provider_credentials_provider" in indexes:
        op.drop_index("ix_provider_credentials_provider", table_name="provider_credentials")
    if "ix_provider_credentials_user_id" in indexes:
        op.drop_index("ix_provider_credentials_user_id", table_name="provider_credentials")
    op.drop_table("provider_credentials")
