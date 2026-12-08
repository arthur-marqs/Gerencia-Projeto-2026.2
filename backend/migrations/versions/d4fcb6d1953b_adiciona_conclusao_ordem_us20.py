"""adiciona conclusao ordem US20

Revision ID: d4fcb6d1953b
Revises: 71994360e89d
Create Date: 2026-12-07 17:00:40.246516

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4fcb6d1953b'
down_revision: Union[str, Sequence[str], None] = '71994360e89d'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('ordens_producao', sa.Column('concluido_em', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('ordens_producao', 'concluido_em')
