"""Cria o histórico de interrupções da produção da US21."""

from alembic import op
import sqlalchemy as sa


revision = "21f6a7c4e830"
down_revision = "d4fcb6d1953b"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "interrupcoes_producao",
        sa.Column("id_interrupcao", sa.UUID(), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("ordem_id", sa.UUID(), sa.ForeignKey("ordens_producao.id_ordem"), nullable=False),
        sa.Column("motivo", sa.Text(), nullable=False),
        sa.Column("registrado_em", sa.DateTime(timezone=True), server_default=sa.func.clock_timestamp(), nullable=False),
        sa.CheckConstraint("length(trim(motivo)) > 0", name="ck_interrupcoes_producao_motivo"),
    )
    op.create_index(
        "ix_interrupcoes_producao_historico", "interrupcoes_producao", ["ordem_id", "registrado_em", "id_interrupcao"]
    )


def downgrade() -> None:
    op.drop_table("interrupcoes_producao")
