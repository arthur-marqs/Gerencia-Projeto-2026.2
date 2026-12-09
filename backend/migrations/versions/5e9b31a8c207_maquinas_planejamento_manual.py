"""Registra a máquina escolhida por ordem no planejamento manual."""
from alembic import op
import sqlalchemy as sa

revision = "5e9b31a8c207"
down_revision = "21f6a7c4e830"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("itens_planejamento", sa.Column("maquina_id", sa.UUID(), nullable=True))
    op.create_foreign_key("fk_item_planejamento_maquina", "itens_planejamento", "maquinas", ["maquina_id"], ["id_maquina"])


def downgrade() -> None:
    op.drop_constraint("fk_item_planejamento_maquina", "itens_planejamento", type_="foreignkey")
    op.drop_column("itens_planejamento", "maquina_id")
