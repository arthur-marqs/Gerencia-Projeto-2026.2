
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_db, require_profiles
from app.api.routes.aprovacoes_planejamento import router as aprovacoes_router
from app.api.routes.replanejamentos import router as replanejamentos_router
from app.api.routes.sugestoes_planejamento import router as sugestoes_router
from app.models.aprovacao_planejamento import AprovacaoPlanejamento, ItemAprovacaoPlanejamento
from app.services.maquinas_planejamento import ordens_com_maquina_invalida
from app.models.item_planejamento import ItemPlanejamento
from app.models.ordem_producao import OrdemProducao
from app.models.planejamento import Planejamento
from app.models.usuario import Usuario
from app.models.sugestao_planejamento import SugestaoPlanejamento
from app.services.vinculos_planejamento import situacao_plano
from app.schemas.planejamento import (
    PlanejamentoCreate,
    PlanejamentoResponse,
    PlanejamentoUpdate,
)


router = APIRouter()
router.include_router(aprovacoes_router)
router.include_router(replanejamentos_router)
router.include_router(sugestoes_router)


def _validar_maquinas(db: Session, dados: PlanejamentoCreate, ordens: list[OrdemProducao]):
    if dados.maquinas_por_ordem is None:
        return
    invalidas = ordens_com_maquina_invalida(db, dados.maquinas_por_ordem, bloquear=True)
    if invalidas:
        codigos = ", ".join(o.codigo for o in ordens if o.id_ordem in invalidas)
        raise HTTPException(422, f"Selecione uma máquina ativa e compatível para: {codigos}.")


def _verificar_aprovacoes(db: Session, ordens_ids: list[UUID]):
    if db.scalar(select(ItemAprovacaoPlanejamento.ordem_id).where(
        ItemAprovacaoPlanejamento.ordem_id.in_(ordens_ids)
    ).limit(1)) is not None:
        raise HTTPException(409, "Uma ou mais ordens já pertencem a uma programação aprovada.")


@router.get("", response_model=list[PlanejamentoResponse])
def listar_planejamentos(
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    planejamentos = db.scalars(
        select(Planejamento)
        .options(selectinload(Planejamento.itens))
        .order_by(Planejamento.criado_em.desc())
    ).all()

    return planejamentos


@router.get("/situacoes", response_model=dict[UUID, str])
def listar_situacoes(
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    planos = db.scalars(select(Planejamento).options(selectinload(Planejamento.itens))).all()
    return {p.id_planejamento: situacao_plano(db, p) for p in planos}


@router.get(
    "/{id_planejamento}",
    response_model=PlanejamentoResponse,
)
def consultar_planejamento(
    id_planejamento: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    planejamento = db.scalar(
        select(Planejamento)
        .options(selectinload(Planejamento.itens))
        .where(Planejamento.id_planejamento == id_planejamento)
    )

    if planejamento is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Planejamento não encontrado.",
        )

    return planejamento


@router.post(
    "",
    response_model=PlanejamentoResponse,
    status_code=status.HTTP_201_CREATED,
)
def criar_planejamento(
    dados: PlanejamentoCreate,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    ordens = list(
        db.scalars(
            select(OrdemProducao).where(
                OrdemProducao.id_ordem.in_(dados.ordens_ids)
            ).order_by(OrdemProducao.id_ordem).with_for_update()
        ).all()
    )

    if len(ordens) != len(dados.ordens_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uma ou mais ordens de produção não foram encontradas.",
        )

    if any(ordem.status != "PENDENTE" for ordem in ordens):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Somente ordens pendentes podem ser planejadas.",
        )

    _verificar_aprovacoes(db, dados.ordens_ids)
    _validar_maquinas(db, dados, ordens)

    ordem_ja_planejada = db.scalar(
        select(ItemPlanejamento.ordem_id).where(
            ItemPlanejamento.ordem_id.in_(dados.ordens_ids)
        )
    )

    if ordem_ja_planejada is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Uma ou mais ordens já pertencem a outro planejamento.",
        )

    planejamento = Planejamento(
        nome=dados.nome,
        criado_por=usuario.id_usuario,
    )

    planejamento.itens = [
        ItemPlanejamento(
            ordem_id=ordem_id,
            maquina_id=(dados.maquinas_por_ordem or {}).get(ordem_id),
            posicao=posicao,
        )
        for posicao, ordem_id in enumerate(
            dados.ordens_ids,
            start=1,
        )
    ]

    db.add(planejamento)

    try:
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não foi possível criar o planejamento.",
        ) from erro

    planejamento = db.scalar(
        select(Planejamento)
        .options(selectinload(Planejamento.itens))
        .where(
            Planejamento.id_planejamento == planejamento.id_planejamento
        )
    )

    return planejamento


@router.put(
    "/{id_planejamento}",
    response_model=PlanejamentoResponse,
)
def atualizar_planejamento(
    id_planejamento: UUID,
    dados: PlanejamentoUpdate,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    planejamento = db.scalar(
        select(Planejamento)
        .options(selectinload(Planejamento.itens))
        .where(Planejamento.id_planejamento == id_planejamento)
        .with_for_update()
    )

    if planejamento is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Planejamento não encontrado.",
        )

    if db.scalar(
        select(AprovacaoPlanejamento.id_aprovacao)
        .where(AprovacaoPlanejamento.planejamento_id == id_planejamento)
    ) is not None:
        raise HTTPException(409, "Um planejamento aprovado não pode ser editado.")

    ids_atuais = {i.ordem_id for i in planejamento.itens}
    ids_novos = set(dados.ordens_ids)
    ordens_bloqueadas = list(db.scalars(
        select(OrdemProducao).where(OrdemProducao.id_ordem.in_(ids_atuais | ids_novos))
        .order_by(OrdemProducao.id_ordem).with_for_update()
    ))
    if any(o.status != "PENDENTE" for o in ordens_bloqueadas if o.id_ordem in ids_atuais):
        raise HTTPException(409, "O planejamento possui ordens que não estão mais pendentes.")
    ordens = [o for o in ordens_bloqueadas if o.id_ordem in ids_novos]

    if len(ordens) != len(dados.ordens_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uma ou mais ordens de produção não foram encontradas.",
        )

    if any(ordem.status != "PENDENTE" for ordem in ordens):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Somente ordens pendentes podem ser planejadas.",
        )

    _verificar_aprovacoes(db, dados.ordens_ids)
    _validar_maquinas(db, dados, ordens)

    ordem_ja_planejada = db.scalar(
        select(ItemPlanejamento.ordem_id).where(
            ItemPlanejamento.ordem_id.in_(dados.ordens_ids),
            ItemPlanejamento.planejamento_id != id_planejamento,
        )
    )

    if ordem_ja_planejada is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Uma ou mais ordens já pertencem a outro planejamento.",
        )

    _verificar_aprovacoes(db, [i.ordem_id for i in planejamento.itens])
    if dados.maquinas_por_ordem is None and any(i.maquina_id is not None for i in planejamento.itens):
        raise HTTPException(422, "Informe as máquinas de todas as ordens para atualizar este planejamento.")

    planejamento.nome = dados.nome

    # Remove os itens antigos antes de inserir a nova sequência.
    planejamento.itens.clear()
    db.flush()

    planejamento.itens = [
        ItemPlanejamento(
            ordem_id=ordem_id,
            maquina_id=(dados.maquinas_por_ordem or {}).get(ordem_id),
            posicao=posicao,
        )
        for posicao, ordem_id in enumerate(
            dados.ordens_ids,
            start=1,
        )
    ]

    try:
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não foi possível atualizar o planejamento.",
        ) from erro

    db.expire_all()

    planejamento = db.scalar(
        select(Planejamento)
        .options(selectinload(Planejamento.itens))
        .where(Planejamento.id_planejamento == id_planejamento)
    )

    return planejamento


@router.delete("/{id_planejamento}", status_code=204, response_class=Response)
def excluir_planejamento(
    id_planejamento: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    plano = db.get(Planejamento, id_planejamento, with_for_update=True)
    if plano is None:
        raise HTTPException(404, "Planejamento não encontrado.")
    ids = [i.ordem_id for i in plano.itens]
    # Plano -> sugestões vinculadas -> ordens. Aprovação vinculada usa a mesma hierarquia.
    sugestoes = list(db.scalars(select(SugestaoPlanejamento).where(
        SugestaoPlanejamento.planejamento_id == id_planejamento
    ).order_by(SugestaoPlanejamento.id_sugestao).with_for_update()))
    ordens = list(db.scalars(select(OrdemProducao).where(OrdemProducao.id_ordem.in_(ids)).order_by(OrdemProducao.id_ordem).with_for_update()))
    if any(o.status != "PENDENTE" for o in ordens) or situacao_plano(db, plano) in ("APROVADO", "PROTEGIDO"):
        raise HTTPException(409, "Planejamento protegido. Não é possível excluir.")
    # Sugestões vinculadas pertencem ao rascunho. Avulsas e aprovações antigas não são apagadas.
    try:
        for sugestao in sugestoes:
            db.delete(sugestao)
        db.flush()
        db.delete(plano)
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(409, "O planejamento possui vínculos protegidos.") from erro
    return Response(status_code=204)
