from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Replanejamento(Base):
    __tablename__ = "replanejamentos"

    id_replanejamento: Mapped[UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()"),
    )
    aprovacao_id: Mapped[UUID] = mapped_column(ForeignKey("aprovacoes_planejamento.id_aprovacao"), index=True)
    criado_por: Mapped[UUID] = mapped_column(ForeignKey("usuarios.id_usuario"))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.clock_timestamp())
    status: Mapped[str] = mapped_column(String(12), server_default="PENDENTE")
    decidido_por: Mapped[UUID | None] = mapped_column(ForeignKey("usuarios.id_usuario"))
    decidido_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    contexto: Mapped[dict] = mapped_column(JSONB)
    proposta: Mapped[dict] = mapped_column(JSONB)

    __table_args__ = (
        CheckConstraint(
            "(status = 'PENDENTE' AND decidido_por IS NULL AND decidido_em IS NULL) OR "
            "(status IN ('APROVADO', 'CANCELADO') AND decidido_por IS NOT NULL AND decidido_em IS NOT NULL)",
            name="ck_replanejamentos_decisao",
        ),
        Index(
            "uq_replanejamentos_pendente", "aprovacao_id", unique=True,
            postgresql_where=text("status = 'PENDENTE'"),
        ),
    )
