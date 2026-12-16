from uuid import UUID

from pydantic import BaseModel

from app.schemas.interrupcao_producao import InterrupcaoProducaoResponse
from app.schemas.ordem_producao import OrdemProducaoResponse


class OrdemHistoricoResponse(OrdemProducaoResponse):
    produto_codigo: str
    produto_nome: str
    produto_unidade: str
    maquina_id: UUID | None
    maquina_codigo: str | None
    maquina_nome: str | None


class DetalheHistoricoResponse(OrdemHistoricoResponse):
    interrupcoes: list[InterrupcaoProducaoResponse]


class PaginaHistoricoResponse(BaseModel):
    pagina: int
    tamanho_pagina: int
    total: int
    total_paginas: int
    itens: list[OrdemHistoricoResponse]
