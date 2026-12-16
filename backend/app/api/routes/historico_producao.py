"""Consulta dos registros persistidos de produção, exclusiva do Planejador."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_profiles
from app.models.aprovacao_planejamento import ItemAprovacaoPlanejamento
from app.models.interrupcao_producao import InterrupcaoProducao
from app.models.maquina import Maquina
from app.models.ordem_producao import OrdemProducao
from app.models.produto import Produto
from app.schemas.historico_producao import (
    DetalheHistoricoResponse, OrdemHistoricoResponse, PaginaHistoricoResponse,
)
from app.schemas.ordem_producao import OrdemProducaoResponse


router = APIRouter(dependencies=[Depends(require_profiles("PLANEJADOR"))])


def _consulta():
    # A máquina registrada na aprovação é a mesma publicada para execução.
    # O outer join preserva ordens legadas sem aprovação ou sem máquina.
    return (
        select(OrdemProducao, Produto, Maquina)
        .join(Produto, Produto.id_produto == OrdemProducao.produto_id)
        .outerjoin(ItemAprovacaoPlanejamento, ItemAprovacaoPlanejamento.ordem_id == OrdemProducao.id_ordem)
        .outerjoin(Maquina, Maquina.id_maquina == ItemAprovacaoPlanejamento.maquina_id)
        .where(OrdemProducao.status == "CONCLUIDA")
    )


def _dados(linha):
    ordem, produto, maquina = linha
    return dict(
        **OrdemProducaoResponse.model_validate(ordem).model_dump(),
        produto_codigo=produto.codigo, produto_nome=produto.nome,
        produto_unidade=produto.unidade,
        maquina_id=maquina.id_maquina if maquina else None,
        maquina_codigo=maquina.codigo if maquina else None,
        maquina_nome=maquina.nome if maquina else None,
    )


@router.get("", response_model=PaginaHistoricoResponse)
def listar_historico(
    codigo: str = Query(default="", max_length=50),
    pagina: int = Query(default=1, ge=1),
    tamanho_pagina: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    filtro = OrdemProducao.codigo.contains(codigo.strip().upper(), autoescape=True)
    total = db.scalar(select(func.count()).select_from(OrdemProducao).where(
        OrdemProducao.status == "CONCLUIDA", filtro,
    ))
    linhas = db.execute(
        _consulta().where(filtro)
        .order_by(OrdemProducao.concluido_em.desc().nulls_last(), OrdemProducao.codigo, OrdemProducao.id_ordem)
        .offset((pagina - 1) * tamanho_pagina).limit(tamanho_pagina)
    ).all()
    return PaginaHistoricoResponse(
        pagina=pagina, tamanho_pagina=tamanho_pagina, total=total,
        total_paginas=(total + tamanho_pagina - 1) // tamanho_pagina,
        itens=[OrdemHistoricoResponse(**_dados(linha)) for linha in linhas],
    )


@router.get("/{id_ordem}", response_model=DetalheHistoricoResponse)
def consultar_detalhes(id_ordem: UUID, db: Session = Depends(get_db)):
    linha = db.execute(_consulta().where(OrdemProducao.id_ordem == id_ordem)).one_or_none()
    if linha is None:
        raise HTTPException(404, "Ordem concluída não encontrada no histórico da produção.")
    interrupcoes = db.scalars(select(InterrupcaoProducao).where(
        InterrupcaoProducao.ordem_id == id_ordem,
    ).order_by(InterrupcaoProducao.registrado_em, InterrupcaoProducao.id_interrupcao)).all()
    return DetalheHistoricoResponse(**_dados(linha), interrupcoes=interrupcoes)
