"""US22: registra tempo efetivo de fabricação e versão para controle concorrente."""
from alembic import op
import sqlalchemy as sa

revision = "22a7c9e4b031"
down_revision = "6b2d91c8a403"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "ordens_producao",
        sa.Column("tempo_real_execucao_minutos", sa.Numeric(14, 3), nullable=True),
    )
    op.add_column(
        "ordens_producao",
        sa.Column("versao_tempo_real", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
    )
    op.create_check_constraint(
        "ck_ordens_producao_tempo_real_positivo",
        "ordens_producao",
        "tempo_real_execucao_minutos IS NULL OR "
        "(tempo_real_execucao_minutos > 0 AND "
        "tempo_real_execucao_minutos <> 'NaN'::numeric)",
    )
    op.create_check_constraint(
        "ck_ordens_producao_versao_tempo_real",
        "ordens_producao",
        "versao_tempo_real >= 0",
    )


def downgrade() -> None:
    op.drop_constraint("ck_ordens_producao_versao_tempo_real", "ordens_producao", type_="check")
    op.drop_constraint("ck_ordens_producao_tempo_real_positivo", "ordens_producao", type_="check")
    op.drop_column("ordens_producao", "versao_tempo_real")
    op.drop_column("ordens_producao", "tempo_real_execucao_minutos")
