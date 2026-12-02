"""Add user specialty_tag and must_change_password for first-login password reset

Revision ID: 0004_user_tags_first_login
Revises: 0003_phase6_monitoring
Create Date: 2026-12-01 14:00:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0004_user_tags_first_login"
down_revision: Union[str, Sequence[str], None] = "0003_phase6_monitoring"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    return column in [c["name"] for c in sa.inspect(bind).get_columns(table)]


def upgrade() -> None:
    if "users" not in sa.inspect(op.get_bind()).get_table_names():
        return
    with op.batch_alter_table("users") as batch_op:
        if not _column_exists("users", "specialty_tag"):
            batch_op.add_column(
                sa.Column(
                    "specialty_tag",
                    sa.String(80),
                    nullable=False,
                    server_default="Software Developer",
                )
            )
        if not _column_exists("users", "must_change_password"):
            batch_op.add_column(
                sa.Column(
                    "must_change_password",
                    sa.Boolean(),
                    nullable=False,
                    server_default=sa.false(),
                )
            )


def downgrade() -> None:
    if "users" not in sa.inspect(op.get_bind()).get_table_names():
        return
    with op.batch_alter_table("users") as batch_op:
        if _column_exists("users", "must_change_password"):
            batch_op.drop_column("must_change_password")
        if _column_exists("users", "specialty_tag"):
            batch_op.drop_column("specialty_tag")
