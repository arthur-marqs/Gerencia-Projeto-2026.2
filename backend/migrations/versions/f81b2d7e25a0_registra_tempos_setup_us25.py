"""US25: registra os tempos previstos de setup manual e aprovado."""

from alembic import op
import sqlalchemy as sa

revision = "f81b2d7e25a0"
down_revision = "34f8a2c6e901"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "sugestoes_planejamento",
        sa.Column("tempo_setup_manual_minutos", sa.BigInteger(), nullable=True),
    )
    op.create_check_constraint(
        "ck_sugestao_setup_manual_previsto",
        "sugestoes_planejamento",
        "tempo_setup_manual_minutos >= 0",
    )
    op.add_column(
        "aprovacoes_planejamento",
        sa.Column("tempo_setup_previsto_minutos", sa.BigInteger(), nullable=True),
    )
    op.create_check_constraint(
        "ck_aprovacao_setup_previsto",
        "aprovacoes_planejamento",
        "tempo_setup_previsto_minutos >= 0",
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_aprovacao_setup_previsto",
        "aprovacoes_planejamento",
        type_="check",
    )
    op.drop_column("aprovacoes_planejamento", "tempo_setup_previsto_minutos")
    op.drop_constraint(
        "ck_sugestao_setup_manual_previsto",
        "sugestoes_planejamento",
        type_="check",
    )
    op.drop_column("sugestoes_planejamento", "tempo_setup_manual_minutos")
