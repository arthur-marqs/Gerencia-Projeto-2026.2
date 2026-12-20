from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class OrdemProducaoCreate(BaseModel):
    codigo: str = Field(min_length=1, max_length=50)
    produto_id: UUID
    quantidade: Decimal = Field(gt=0, max_digits=14, decimal_places=3)

    prazo: date | None = None
    prioridade: Literal["Baixa", "Média", "Alta"] | None = None
    duracao_estimada_minutos: int | None = Field(default=None, gt=0, le=2147483647, strict=True)

    @field_validator("codigo", mode="before")
    @classmethod
    def normalizar_codigo(cls, valor: str) -> str:
        if isinstance(valor, str):
            return valor.strip().upper()
        return valor


class DuracaoEstimadaUpdate(BaseModel):
    duracao_estimada_minutos: int = Field(gt=0, strict=True)

    @field_validator("duracao_estimada_minutos", mode="before")
    @classmethod
    def validar_duracao_estimada(cls, valor: object) -> int:
        if isinstance(valor, bool) or not isinstance(valor, int) or valor <= 0:
            raise ValueError(
                "A duração estimada é inválida. Informe um número inteiro de minutos maior que zero."
            )
        return valor


TEMPO_REAL_OBRIGATORIO = "Informe o tempo real de execução em minutos."
TEMPO_REAL_INVALIDO = "O tempo real deve ser um número maior que zero."


class ProgramacaoParaInicio(BaseModel):
    aprovacao_id: UUID
    posicao: int = Field(gt=0)
    maquina_id: UUID | None


class TempoRealExecucaoUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tempo_real_execucao_minutos: Decimal = Field(
        gt=0, max_digits=14, decimal_places=3, allow_inf_nan=False,
        description="Minutos efetivos de fabricação, sem as interrupções.",
    )
    versao_tempo_real: int = Field(ge=0, le=9223372036854775806, strict=True)

    @model_validator(mode="before")
    @classmethod
    def validar_preenchimento(cls, dados: object) -> object:
        if isinstance(dados, dict):
            valor = dados.get("tempo_real_execucao_minutos")
            if valor is None or (isinstance(valor, str) and not valor.strip()):
                raise ValueError(TEMPO_REAL_OBRIGATORIO)
        return dados

    @field_validator("tempo_real_execucao_minutos", mode="before")
    @classmethod
    def validar_tempo_real(cls, valor: object) -> Decimal:
        if isinstance(valor, bool) or not isinstance(valor, (str, int, float, Decimal)):
            raise ValueError(TEMPO_REAL_INVALIDO)
        try:
            numero = Decimal(str(valor).strip())
        except (InvalidOperation, ValueError) as erro:
            raise ValueError(TEMPO_REAL_INVALIDO) from erro
        if not numero.is_finite() or numero <= 0:
            raise ValueError(TEMPO_REAL_INVALIDO)
        return numero


class OrdemProducaoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_ordem: UUID
    codigo: str
    produto_id: UUID
    quantidade: Decimal
    duracao_estimada_minutos: int | None
    tempo_real_execucao_minutos: Decimal | None = None
    versao_tempo_real: int = 0
    status: str
    iniciado_em: datetime | None = None
    concluido_em: datetime | None = None
    criado_em: datetime
    prazo: date | None
    prioridade: str | None


class OrdemProducaoUpdate(BaseModel):
    prazo: date
    prioridade: Literal["Baixa", "Média", "Alta"]

    @field_validator("prazo", mode="before")
    @classmethod
    def validar_prazo_obrigatorio(cls, valor: object) -> object:
        if valor is None or valor == "":
            raise ValueError("O prazo é obrigatório.")
        return valor

    @field_validator("prazo")
    @classmethod
    def validar_prazo_nao_passado(cls, valor: date) -> date:
        if valor < date.today():
            raise ValueError("O prazo não pode estar no passado.")
        return valor

    @field_validator("prioridade", mode="before")
    @classmethod
    def validar_prioridade(cls, valor: object) -> object:
        if not isinstance(valor, str) or valor not in {"Baixa", "Média", "Alta"}:
            raise ValueError(
                "Uma prioridade válida entre Baixa, Média e Alta é obrigatória."
            )
        return valor


class OrdemProducaoEdicao(OrdemProducaoCreate):
    # O estado original permite rejeitar uma edição aberta antes de outra gravação.
    anterior: OrdemProducaoCreate
