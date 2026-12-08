from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class InterrupcaoProducao(Base):
    __tablename__ = "interrupcoes_producao"

    id_interrupcao: Mapped[UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    ordem_id: Mapped[UUID] = mapped_column(ForeignKey("ordens_producao.id_ordem"))
    motivo: Mapped[str] = mapped_column(Text)
    registrado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )

    __table_args__ = (
        CheckConstraint("length(trim(motivo)) > 0", name="ck_interrupcoes_producao_motivo"),
        Index("ix_interrupcoes_producao_historico", "ordem_id", "registrado_em", "id_interrupcao"),
    )
