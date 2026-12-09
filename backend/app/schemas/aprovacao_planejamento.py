from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import AliasPath, BaseModel, ConfigDict, Field

OrigemPlanejamento = Literal["manual", "sugerida"]


class AprovacaoPlanejamentoCreate(BaseModel):
    origem: OrigemPlanejamento | None = None
    origem_id: UUID | None = None
    ordens_ids: list[UUID] | None = None
    # Identifica a comparação efetivamente revisada no novo fluxo.
    comparacao_sugestao_id: UUID | None = None


class ItemAprovacaoPlanejamentoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    ordem_id: UUID
    codigo_ordem: str = Field(validation_alias=AliasPath("ordem", "codigo"))
    posicao: int
    maquina_id: UUID | None = None
    codigo_maquina: str | None = Field(default=None, validation_alias=AliasPath("maquina", "codigo"))


class SequenciaParaAprovacaoResponse(BaseModel):
    origem: OrigemPlanejamento
    origem_id: UUID
    nome: str
    itens: list[ItemAprovacaoPlanejamentoResponse]


class CandidatoAprovacaoResponse(SequenciaParaAprovacaoResponse):
    criado_em: datetime


class AprovacaoPlanejamentoResponse(SequenciaParaAprovacaoResponse):
    id_aprovacao: UUID
    status: Literal["APROVADO"] = "APROVADO"
    aprovado_por: UUID
    aprovado_em: datetime


class ResumoAprovacaoResponse(BaseModel):
    id_aprovacao: UUID
    origem: OrigemPlanejamento
    nome: str
    aprovado_em: datetime
    total_ordens: int


class PaginacaoResponse(BaseModel):
    pagina: int
    tamanho_pagina: int
    total: int
    total_paginas: int


class PaginaAprovacoesResponse(PaginacaoResponse):
    itens: list[ResumoAprovacaoResponse]


class ItemSequenciaAprovadaResponse(ItemAprovacaoPlanejamentoResponse):
    nome_maquina: str | None = Field(default=None, validation_alias=AliasPath("maquina", "nome"))
    codigo_produto: str = Field(validation_alias=AliasPath("ordem", "produto", "codigo"))
    nome_produto: str = Field(validation_alias=AliasPath("ordem", "produto", "nome"))
    unidade: str = Field(validation_alias=AliasPath("ordem", "produto", "unidade"))
    quantidade: Decimal = Field(validation_alias=AliasPath("ordem", "quantidade"))
    prazo: date | None = Field(default=None, validation_alias=AliasPath("ordem", "prazo"))
    prioridade: str | None = Field(default=None, validation_alias=AliasPath("ordem", "prioridade"))
    duracao_estimada_minutos: int | None = Field(default=None, validation_alias=AliasPath("ordem", "duracao_estimada_minutos"))
    tempo_real_execucao_minutos: Decimal | None = Field(
        default=None, validation_alias=AliasPath("ordem", "tempo_real_execucao_minutos"),
    )
    versao_tempo_real: int = Field(
        default=0, validation_alias=AliasPath("ordem", "versao_tempo_real"),
    )
    status_ordem: str = Field(validation_alias=AliasPath("ordem", "status"))
    iniciado_em: datetime | None = Field(
        default=None,
        validation_alias=AliasPath("ordem", "iniciado_em"),
    )
    concluido_em: datetime | None = Field(
        default=None,
        validation_alias=AliasPath("ordem", "concluido_em"),
    )


class PaginaSequenciaAprovadaResponse(PaginacaoResponse):
    id_aprovacao: UUID
    itens: list[ItemSequenciaAprovadaResponse]


class MaquinaExecucaoResponse(BaseModel):
    maquina_id: UUID | None
    codigo: str | None
    nome: str | None
    total: int


class IndicadoresExecucaoResponse(BaseModel):
    total: int
    estados: dict[str, int]
    maquinas: list[MaquinaExecucaoResponse]
