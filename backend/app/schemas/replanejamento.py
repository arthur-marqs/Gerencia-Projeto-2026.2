from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class OrdemReplanejada(BaseModel):
    ordem_id: UUID
    codigo_ordem: str
    posicao_anterior: int
    posicao: int
    maquina_anterior_id: UUID | None
    maquina_id: UUID
    codigo_maquina: str
    setup_minutos: int
    prazo: date | None
    prioridade: str | None
    duracao_estimada_minutos: int | None


class OrdemPreservada(BaseModel):
    ordem_id: UUID
    codigo_ordem: str
    posicao: int
    maquina_id: UUID | None
    status: str


class ReplanejamentoResponse(BaseModel):
    id_replanejamento: UUID
    aprovacao_id: UUID
    status: Literal["PENDENTE", "APROVADO", "CANCELADO"]
    decidido_em: datetime | None
    motivos: list[str]
    pendentes: list[OrdemReplanejada]
    preservadas: list[OrdemPreservada]
