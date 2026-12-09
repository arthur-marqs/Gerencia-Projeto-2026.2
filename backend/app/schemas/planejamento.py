
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class PlanejamentoCreate(BaseModel):
    nome: str = Field(min_length=1, max_length=150)
    ordens_ids: list[UUID] = Field(min_length=1)
    # Ausência do campo mantém compatibilidade com clientes antigos.
    maquinas_por_ordem: dict[UUID, UUID] | None = None

    @model_validator(mode="after")
    def validar_maquinas(self):
        if self.maquinas_por_ordem is not None and set(self.maquinas_por_ordem) != set(self.ordens_ids):
            raise ValueError("Informe exatamente uma máquina para cada ordem selecionada.")
        return self

    @field_validator("nome")
    @classmethod
    def validar_nome(cls, valor: str) -> str:
        nome = valor.strip()

        if not nome:
            raise ValueError("O nome do planejamento é obrigatório.")

        return nome

    @field_validator("ordens_ids")
    @classmethod
    def validar_ordens(cls, valores: list[UUID]) -> list[UUID]:
        if len(valores) != len(set(valores)):
            raise ValueError(
                "Uma ordem não pode aparecer mais de uma vez no planejamento."
            )

        return valores


class ItemPlanejamentoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_item: UUID
    ordem_id: UUID
    posicao: int
    maquina_id: UUID | None = None


class PlanejamentoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_planejamento: UUID
    nome: str
    criado_por: UUID
    criado_em: datetime
    itens: list[ItemPlanejamentoResponse]

class PlanejamentoUpdate(PlanejamentoCreate):
    pass


class SugestaoPlanejamentoCreate(BaseModel):
    ordens_ids: list[UUID]
    planejamento_id: UUID | None = None


class ItemSugestaoPlanejamentoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    ordem_id: UUID
    maquina_id: UUID | None = None
    posicao: int
    posicao_original: int
    setup_minutos: int


class SugestaoPlanejamentoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_sugestao: UUID
    planejamento_id: UUID | None = None
    geracao: int | None = None
    criado_por: UUID
    criado_em: datetime
    tempo_setup_original_minutos: int
    tempo_setup_total_minutos: int
    itens: list[ItemSugestaoPlanejamentoResponse]


class ComparacaoSetupResponse(BaseModel):
    manual_minutos: int
    sugerido_minutos: int
    diferenca_minutos: int
    referencia: Literal["registrado", "atual"]


class CargaMaquinaResponse(BaseModel):
    maquina_id: UUID
    fabricacao_minutos: int
    setup_minutos: int
    carga_minutos: int
    ordens_atrasadas: int


class IndicadoresAlternativaResponse(BaseModel):
    fabricacao_minutos: int
    setup_minutos: int
    conclusao_minutos: int
    ordens_atrasadas: int
    atrasadas_alta: int
    atrasadas_media: int
    atrasadas_baixa: int
    maquinas: list[CargaMaquinaResponse]


class IndicadoresComparacaoResponse(BaseModel):
    inicio_simulacao: datetime
    manual: IndicadoresAlternativaResponse
    sugerida: IndicadoresAlternativaResponse
    recomendacao: Literal["EMPATE", "MANUAL", "SUGERIDA", "DECISAO"]


class ComparacaoPlanejamentoResponse(BaseModel):
    planejamento: PlanejamentoResponse
    sugestao: SugestaoPlanejamentoResponse
    setup: ComparacaoSetupResponse | None
    indicadores: IndicadoresComparacaoResponse | None = None
