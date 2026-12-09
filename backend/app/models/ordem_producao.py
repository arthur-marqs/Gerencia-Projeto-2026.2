from decimal import Decimal
from datetime import date
from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.produto import Produto
    from app.models.ordem_producao_operacao import OrdemProducaoOperacao


class OrdemProducao(Base):
    __tablename__ = "ordens_producao"

    id_ordem: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )
    codigo: Mapped[str] = mapped_column(String(50), nullable=False)
    produto_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("produtos.id_produto", name="fk_ordens_producao_produto_id"),
        nullable=False,
    )
    quantidade: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    duracao_estimada_minutos: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )
    tempo_real_execucao_minutos: Mapped[Decimal | None] = mapped_column(
        Numeric(14, 3), nullable=True,
    )
    versao_tempo_real: Mapped[int] = mapped_column(
        BigInteger, nullable=False, server_default=text("0"),
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, server_default=text("'PENDENTE'")
    )
    criado_por: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("usuarios.id_usuario", name="fk_ordens_producao_criado_por"),
        nullable=False,
    )
    operacao_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        nullable=True,
    )
    criado_em: Mapped[DateTime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.current_timestamp(),
    )
    iniciado_em: Mapped[DateTime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    concluido_em: Mapped[DateTime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    prazo: Mapped[date | None] = mapped_column(nullable=True)
    prioridade: Mapped[str | None] = mapped_column(String(10), nullable=True)

    produto: Mapped["Produto"] = relationship()
    operacao: Mapped["OrdemProducaoOperacao | None"] = relationship(
        back_populates="ordem",
        uselist=False,
    )

    __table_args__ = (
        UniqueConstraint("codigo", name="uq_ordens_producao_codigo"),
        UniqueConstraint("operacao_id", name="uq_ordens_producao_operacao_id"),
        ForeignKeyConstraint(
            ["operacao_id"],
            ["ordens_producao_operacoes.id_operacao"],
            name="fk_ordens_producao_operacao_id",
        ),
        CheckConstraint(
            "codigo = upper(trim(codigo)) AND length(codigo) > 0",
            name="ck_ordens_producao_codigo",
        ),
        CheckConstraint(
            "quantidade > 0",
            name="ck_ordens_producao_quantidade_positiva",
        ),
        CheckConstraint(
            "duracao_estimada_minutos IS NULL OR duracao_estimada_minutos > 0",
            name="ck_ordens_producao_duracao_estimada_positiva",
        ),
        CheckConstraint(
            "tempo_real_execucao_minutos IS NULL OR "
            "(tempo_real_execucao_minutos > 0 AND "
            "tempo_real_execucao_minutos <> 'NaN'::numeric)",
            name="ck_ordens_producao_tempo_real_positivo",
        ),
        CheckConstraint(
            "versao_tempo_real >= 0",
            name="ck_ordens_producao_versao_tempo_real",
        ),
        CheckConstraint(
            "length(trim(status)) > 0",
            name="ck_ordens_producao_status",
        ),
        CheckConstraint(
            "status <> 'EM_PRODUCAO'",
            name="ck_ordens_producao_estado_canonico",
        ),
        CheckConstraint(
            "prioridade IS NULL OR prioridade IN ('Baixa', 'Média', 'Alta')",
            name="ck_ordens_producao_prioridade",
        ),
    )
