"""Add user profile fields and OTP challenges.

Revision ID: 0003_user_profile_and_otp
Revises: 0002_authentication_schema
"""
import sqlalchemy as sa
from alembic import op


revision = "0003_user_profile_and_otp"
down_revision = "0002_authentication_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("phone", sa.String(length=32), nullable=True))
        batch_op.add_column(sa.Column("location", sa.String(length=255), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("age", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("education_level", sa.String(length=255), nullable=False, server_default=""))
    op.create_index("ix_users_phone", "users", ["phone"], unique=False)

    op.create_table(
        "otp_challenges",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True),
        sa.Column("identifier_hash", sa.String(length=64), nullable=False),
        sa.Column("otp_hash", sa.String(length=64), nullable=False),
        sa.Column("purpose", sa.String(length=32), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_otp_challenges_user_id", "otp_challenges", ["user_id"])
    op.create_index("ix_otp_challenges_identifier_hash", "otp_challenges", ["identifier_hash"])
    op.create_index("ix_otp_challenges_otp_hash", "otp_challenges", ["otp_hash"], unique=False)
    op.create_index("ix_otp_challenges_purpose", "otp_challenges", ["purpose"])


def downgrade() -> None:
    op.drop_table("otp_challenges")
    op.drop_index("ix_users_phone", table_name="users")
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("education_level")
        batch_op.drop_column("age")
        batch_op.drop_column("location")
        batch_op.drop_column("phone")
