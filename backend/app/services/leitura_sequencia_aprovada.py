"""Leitura paginada da publicação persistida; não executa sequenciamento."""
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select, true
from sqlalchemy.orm import Session, aliased, joinedload, raiseload

from app.models.aprovacao_planejamento import AprovacaoPlanejamento, ItemAprovacaoPlanejamento
from app.models.maquina import Maquina
from app.models.ordem_producao import OrdemProducao
from app.models.produto import Produto
from app.schemas.aprovacao_planejamento import PaginaSequenciaAprovadaResponse


def consultar_pagina(
    db: Session, aprovacao_id: UUID, pagina: int, tamanho_pagina: int,
    *, status_ordem: str | None = None, maquina_id: UUID | None = None, sem_maquina: bool = False,
) -> PaginaSequenciaAprovadaResponse:
    # Consulta somente a chave, sem materializar o planejamento ou suas coleções.
    if db.scalar(select(AprovacaoPlanejamento.id_aprovacao).where(
        AprovacaoPlanejamento.id_aprovacao == aprovacao_id,
    )) is None:
        raise HTTPException(404, "Planejamento aprovado não encontrado.")

    if sem_maquina and maquina_id is not None:
        raise HTTPException(422, "Informe uma máquina ou selecione sem máquina.")
    filtros = [ItemAprovacaoPlanejamento.aprovacao_id == aprovacao_id]
    if status_ordem is not None:
        filtros.append(OrdemProducao.status == status_ordem)
    if sem_maquina:
        filtros.append(ItemAprovacaoPlanejamento.maquina_id.is_(None))
    elif maquina_id is not None:
        filtros.append(ItemAprovacaoPlanejamento.maquina_id == maquina_id)
    contagem = select(func.count().label("total")).select_from(ItemAprovacaoPlanejamento)
    consulta = select(ItemAprovacaoPlanejamento)
    if status_ordem is not None:
        contagem = contagem.join(ItemAprovacaoPlanejamento.ordem)
        consulta = consulta.join(ItemAprovacaoPlanejamento.ordem)
    contagem = contagem.where(*filtros).subquery()
    itens_pagina = aliased(
        ItemAprovacaoPlanejamento,
        consulta.where(*filtros)
        .order_by(ItemAprovacaoPlanejamento.posicao)
        .offset((pagina - 1) * tamanho_pagina).limit(tamanho_pagina)
        .subquery(),
    )
    # Uma instrução lê o total e a página na mesma visão do banco. A junção
    # externa ainda devolve o total quando a página está vazia.
    linhas = db.execute(
        select(contagem.c.total, itens_pagina)
        .select_from(contagem)
        .outerjoin(itens_pagina, true())
        .options(
            joinedload(itens_pagina.ordem).load_only(
                OrdemProducao.codigo, OrdemProducao.status,
                OrdemProducao.iniciado_em, OrdemProducao.concluido_em,
                OrdemProducao.produto_id, OrdemProducao.quantidade,
                OrdemProducao.prazo, OrdemProducao.prioridade,
                OrdemProducao.duracao_estimada_minutos,
                OrdemProducao.tempo_real_execucao_minutos, OrdemProducao.versao_tempo_real,
                raiseload=True,
            ).joinedload(OrdemProducao.produto).load_only(
                Produto.codigo, Produto.nome, Produto.unidade, raiseload=True,
            ),
            joinedload(itens_pagina.maquina).load_only(
                Maquina.codigo, Maquina.nome, raiseload=True,
            ),
            raiseload("*"),
        )
        .order_by(itens_pagina.posicao)
    ).all()
    total = linhas[0][0]
    itens = [item for _, item in linhas if item is not None]
    return PaginaSequenciaAprovadaResponse(
        id_aprovacao=aprovacao_id, pagina=pagina, tamanho_pagina=tamanho_pagina,
        total=total, total_paginas=(total + tamanho_pagina - 1) // tamanho_pagina,
        itens=itens,
    )
