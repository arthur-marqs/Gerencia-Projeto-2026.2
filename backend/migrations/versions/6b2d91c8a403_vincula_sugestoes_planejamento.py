"""Vincula novas sugestões a um planejamento e registra sua geração."""
from alembic import op
import sqlalchemy as sa

revision = "6b2d91c8a403"
down_revision = "5e9b31a8c207"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("sugestoes_planejamento", sa.Column("planejamento_id", sa.UUID(), nullable=True))
    op.add_column("sugestoes_planejamento", sa.Column("geracao", sa.Integer(), nullable=True))
    op.add_column("sugestoes_planejamento", sa.Column("assinatura", sa.String(64), nullable=True))
    op.create_foreign_key("fk_sugestao_plano", "sugestoes_planejamento", "planejamentos", ["planejamento_id"], ["id_planejamento"])
    op.create_index("ix_sugestoes_planejamento_planejamento_id", "sugestoes_planejamento", ["planejamento_id"])
    op.create_unique_constraint("uq_sugestao_plano_geracao", "sugestoes_planejamento", ["planejamento_id", "geracao"])
    op.create_check_constraint("ck_sugestao_vinculo", "sugestoes_planejamento", "(planejamento_id IS NULL AND geracao IS NULL AND assinatura IS NULL) OR (planejamento_id IS NOT NULL AND geracao IS NOT NULL AND geracao > 0 AND assinatura IS NOT NULL)")


def downgrade():
    op.drop_constraint("ck_sugestao_vinculo", "sugestoes_planejamento", type_="check")
    op.drop_constraint("uq_sugestao_plano_geracao", "sugestoes_planejamento", type_="unique")
    op.drop_index("ix_sugestoes_planejamento_planejamento_id", table_name="sugestoes_planejamento")
    op.drop_constraint("fk_sugestao_plano", "sugestoes_planejamento", type_="foreignkey")
    for coluna in ("assinatura", "geracao", "planejamento_id"):
        op.drop_column("sugestoes_planejamento", coluna)
