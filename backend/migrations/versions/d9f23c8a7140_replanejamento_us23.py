"""US23: propostas e histórico da programação vigente."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "d9f23c8a7140"
down_revision = "34f8a2c6e901"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("aprovacoes_planejamento", sa.Column("contexto_replanejamento", postgresql.JSONB()))
    op.drop_constraint("uq_item_aprovacao_posicao", "itens_aprovacao_planejamento", type_="unique")
    op.create_unique_constraint(
        "uq_item_aprovacao_posicao", "itens_aprovacao_planejamento", ["aprovacao_id", "posicao"],
        deferrable=True, initially="IMMEDIATE",
    )
    op.create_table(
        "replanejamentos",
        sa.Column("id_replanejamento", sa.Uuid(), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("aprovacao_id", sa.Uuid(), sa.ForeignKey("aprovacoes_planejamento.id_aprovacao"), nullable=False),
        sa.Column("criado_por", sa.Uuid(), sa.ForeignKey("usuarios.id_usuario"), nullable=False),
        sa.Column("criado_em", sa.DateTime(timezone=True), server_default=sa.text("clock_timestamp()"), nullable=False),
        sa.Column("status", sa.String(12), server_default="PENDENTE", nullable=False),
        sa.Column("decidido_por", sa.Uuid(), sa.ForeignKey("usuarios.id_usuario")),
        sa.Column("decidido_em", sa.DateTime(timezone=True)),
        sa.Column("contexto", postgresql.JSONB(), nullable=False),
        sa.Column("proposta", postgresql.JSONB(), nullable=False),
        sa.CheckConstraint(
            "(status = 'PENDENTE' AND decidido_por IS NULL AND decidido_em IS NULL) OR "
            "(status IN ('APROVADO', 'CANCELADO') AND decidido_por IS NOT NULL AND decidido_em IS NOT NULL)",
            name="ck_replanejamentos_decisao",
        ),
    )
    op.create_index("ix_replanejamentos_aprovacao_id", "replanejamentos", ["aprovacao_id"])
    op.create_index(
        "uq_replanejamentos_pendente", "replanejamentos", ["aprovacao_id"], unique=True,
        postgresql_where=sa.text("status = 'PENDENTE'"),
    )
    # A primeira referência dos planos legados é o catálogo disponível na
    # migração. A programação publicada e as datas originais são preservadas.
    op.execute("""
        WITH dados AS (
            SELECT i.aprovacao_id, o.id_ordem, p.family_id,
                   jsonb_build_object(
                       'produto_id', p.id_produto, 'familia_id', p.family_id,
                       'produto_ativo', p.ativo, 'familia_ativa', f.is_active,
                       'prazo', o.prazo, 'prioridade', o.prioridade,
                       'duracao', o.duracao_estimada_minutos, 'quantidade', o.quantidade::text,
                       'maquinas', COALESCE((
                           SELECT jsonb_object_agg(m.id_maquina, m.codigo)
                           FROM produto_maquina pm JOIN maquinas m ON m.id_maquina = pm.id_maquina
                           WHERE pm.id_produto = p.id_produto AND m.ativo
                       ), '{}'::jsonb)
                   ) AS entrada
            FROM itens_aprovacao_planejamento i
            JOIN ordens_producao o ON o.id_ordem = i.ordem_id
            JOIN produtos p ON p.id_produto = o.produto_id
            LEFT JOIN families f ON f.id = p.family_id
        ), bases AS (
            SELECT aprovacao_id, jsonb_object_agg(id_ordem, entrada) AS ordens,
                   array_agg(DISTINCT family_id) AS familias
            FROM dados GROUP BY aprovacao_id
        )
        UPDATE aprovacoes_planejamento a
        SET contexto_replanejamento = jsonb_build_object(
            'ordens', b.ordens,
            'setups', COALESCE((
                SELECT jsonb_object_agg(t.familia_origem_id || '/' || t.familia_destino_id, t.tempo_setup_minutos)
                FROM tempos_setup_familias t
                WHERE t.familia_origem_id = ANY(b.familias) AND t.familia_destino_id = ANY(b.familias)
            ), '{}'::jsonb)
        )
        FROM bases b WHERE b.aprovacao_id = a.id_aprovacao
    """)


def downgrade() -> None:
    op.drop_table("replanejamentos")
    op.drop_constraint("uq_item_aprovacao_posicao", "itens_aprovacao_planejamento", type_="unique")
    op.create_unique_constraint(
        "uq_item_aprovacao_posicao", "itens_aprovacao_planejamento", ["aprovacao_id", "posicao"],
    )
    op.drop_column("aprovacoes_planejamento", "contexto_replanejamento")
