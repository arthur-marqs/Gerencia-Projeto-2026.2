from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, model_validator


MOTIVO_OBRIGATORIO = "O preenchimento do motivo é obrigatório."


class InterrupcaoProducaoCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    motivo: str

    @model_validator(mode="before")
    @classmethod
    def validar_motivo(cls, dados):
        if isinstance(dados, dict):
            motivo = dados.get("motivo")
            if motivo is None or (isinstance(motivo, str) and not motivo.strip()):
                raise ValueError(MOTIVO_OBRIGATORIO)
        return dados


class InterrupcaoProducaoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_interrupcao: UUID
    ordem_id: UUID
    motivo: str
    registrado_em: datetime
