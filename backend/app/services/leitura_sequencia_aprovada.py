"""Leitura paginada da publicação persistida; não executa sequenciamento."""
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, raiseload

from app.models.aprovacao_planejamento import AprovacaoPlanejamento, ItemAprovacaoPlanejamento
from app.models.maquina import Maquina
from app.models.ordem_producao import OrdemProducao
from app.schemas.aprovacao_planejamento import PaginaSequenciaAprovadaResponse


def consultar_pagina(
    db: Session, aprovacao_id: UUID, pagina: int, tamanho_pagina: int,
) -> PaginaSequenciaAprovadaResponse:
    # Consulta somente a chave, sem materializar o planejamento ou suas coleções.
    if db.scalar(select(AprovacaoPlanejamento.id_aprovacao).where(
        AprovacaoPlanejamento.id_aprovacao == aprovacao_id,
    )) is None:
        raise HTTPException(404, "Planejamento aprovado não encontrado.")

    filtro = ItemAprovacaoPlanejamento.aprovacao_id == aprovacao_id
    total = db.scalar(select(func.count()).select_from(ItemAprovacaoPlanejamento).where(filtro))
    itens = db.scalars(
        select(ItemAprovacaoPlanejamento)
        .options(
            joinedload(ItemAprovacaoPlanejamento.ordem).load_only(
                OrdemProducao.codigo, OrdemProducao.status,
                OrdemProducao.iniciado_em, OrdemProducao.concluido_em,
                raiseload=True,
            ),
            joinedload(ItemAprovacaoPlanejamento.maquina).load_only(
                Maquina.codigo, raiseload=True,
            ),
            raiseload("*"),
        )
        .where(filtro)
        # A constraint uq_item_aprovacao_posicao já fornece o índice composto.
        .order_by(ItemAprovacaoPlanejamento.posicao)
        .offset((pagina - 1) * tamanho_pagina).limit(tamanho_pagina)
    ).all()
    return PaginaSequenciaAprovadaResponse(
        id_aprovacao=aprovacao_id, pagina=pagina, tamanho_pagina=tamanho_pagina,
        total=total, total_paginas=(total + tamanho_pagina - 1) // tamanho_pagina,
        itens=itens,
    )
