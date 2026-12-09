from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import and_, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.api.deps import get_db, require_profiles
from app.models.aprovacao_planejamento import AprovacaoPlanejamento, ItemAprovacaoPlanejamento
from app.models.item_planejamento import ItemPlanejamento
from app.models.maquina import Maquina
from app.models.ordem_producao import OrdemProducao
from app.models.planejamento import Planejamento
from app.models.produto_maquina import produto_maquina
from app.models.sugestao_planejamento import ItemSugestaoPlanejamento, SugestaoPlanejamento
from app.models.usuario import Usuario
from app.services.maquinas_planejamento import ordens_com_maquina_invalida
from app.services.vinculos_planejamento import sugestao_vigente
from app.schemas.aprovacao_planejamento import (
    AprovacaoPlanejamentoCreate,
    AprovacaoPlanejamentoResponse,
    CandidatoAprovacaoResponse,
    PaginaAprovacoesResponse,
    PaginaSequenciaAprovadaResponse,
    ResumoAprovacaoResponse,
    IndicadoresExecucaoResponse,
    MaquinaExecucaoResponse,
)

router = APIRouter(prefix="/aprovacoes")

SEM_PLANEJAMENTO = "Não existe planejamento disponível para aprovação."
ORDENS_JA_APROVADAS = "Uma ou mais ordens já fazem parte de um planejamento aprovado."
SUGESTAO_INDISPONIVEL = (
    "A sugestão ficou indisponível para aprovação. "
    "Gere uma sequência sugerida atualizada."
)
ITENS_MANUAIS = selectinload(Planejamento.itens).options(joinedload(ItemPlanejamento.ordem), joinedload(ItemPlanejamento.maquina))
ITENS_SUGERIDOS = selectinload(SugestaoPlanejamento.itens).options(
    joinedload(ItemSugestaoPlanejamento.ordem),
    joinedload(ItemSugestaoPlanejamento.maquina),
)
ITENS_APROVADOS = selectinload(AprovacaoPlanejamento.itens).options(
    joinedload(ItemAprovacaoPlanejamento.ordem),
    joinedload(ItemAprovacaoPlanejamento.maquina),
)


def _vinculos_com_maquinas_ativas():
    return (
        select(produto_maquina.c.id_maquina)
        .join(Maquina, Maquina.id_maquina == produto_maquina.c.id_maquina)
        .where(Maquina.ativo.is_(True))
    )


def _candidato(fonte: Planejamento | SugestaoPlanejamento, db: Session) -> CandidatoAprovacaoResponse:
    if isinstance(fonte, Planejamento):
        return CandidatoAprovacaoResponse(
            origem="manual", origem_id=fonte.id_planejamento, nome=fonte.nome,
            criado_em=fonte.criado_em, itens=fonte.itens,
        )

    plano = db.get(Planejamento, fonte.planejamento_id) if fonte.planejamento_id else None
    return CandidatoAprovacaoResponse(
        origem="sugerida", origem_id=fonte.id_sugestao, nome=plano.nome if plano else "Sequência sugerida",
        criado_em=fonte.criado_em, itens=fonte.itens,
    )


def _resposta_aprovada(aprovacao: AprovacaoPlanejamento) -> AprovacaoPlanejamentoResponse:
    return AprovacaoPlanejamentoResponse(
        id_aprovacao=aprovacao.id_aprovacao,
        origem="manual" if aprovacao.planejamento_id is not None else "sugerida",
        origem_id=aprovacao.planejamento_id or aprovacao.sugestao_id,
        nome=aprovacao.nome,
        itens=aprovacao.itens,
        aprovado_por=aprovacao.aprovado_por,
        aprovado_em=aprovacao.aprovado_em,
    )


@router.get("/candidatos", response_model=list[CandidatoAprovacaoResponse])
def listar_candidatos(
    legado: bool = Query(default=False),
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    ocupadas = set(db.scalars(select(ItemAprovacaoPlanejamento.ordem_id)))
    manuais = list(db.scalars(select(Planejamento).options(ITENS_MANUAIS)))
    atribuicoes_manuais = {i.ordem_id: i.maquina_id for plano in manuais for i in plano.itens if i.maquina_id is not None}
    invalidas = ordens_com_maquina_invalida(db, atribuicoes_manuais)
    manuais = [plano for plano in manuais if not any(i.ordem_id in invalidas for i in plano.itens)
               and (all(i.maquina_id is None for i in plano.itens) or all(i.maquina_id is not None for i in plano.itens))]
    vinculo_elegivel = _vinculos_com_maquinas_ativas().where(
        produto_maquina.c.id_produto == OrdemProducao.produto_id,
        produto_maquina.c.id_maquina == ItemSugestaoPlanejamento.maquina_id,
    ).exists()
    tem_item_inelegivel = (
        select(ItemSugestaoPlanejamento.ordem_id)
        .join(ItemSugestaoPlanejamento.ordem)
        .where(
            ItemSugestaoPlanejamento.sugestao_id == SugestaoPlanejamento.id_sugestao,
            ~vinculo_elegivel,
        )
        .exists()
    )
    sugeridas = db.scalars(
        select(SugestaoPlanejamento).options(ITENS_SUGERIDOS).where(~tem_item_inelegivel)
    )
    if legado:
        manuais = [plano for plano in manuais if all(i.maquina_id is None for i in plano.itens)]
        sugeridas = [sugestao for sugestao in sugeridas if sugestao.planejamento_id is None]
    candidatos = [
        _candidato(fonte, db)
        for fontes in (manuais, sugeridas)
        for fonte in fontes
        if (not isinstance(fonte, SugestaoPlanejamento) or sugestao_vigente(db, fonte))
        and fonte.itens and all(
            item.ordem.status == "PENDENTE" and item.ordem_id not in ocupadas
            for item in fonte.itens
        )
    ]
    return sorted(candidatos, key=lambda candidato: (candidato.criado_em, candidato.origem_id), reverse=True)


@router.get("", response_model=list[AprovacaoPlanejamentoResponse])
def listar_aprovacoes(
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR", "OPERADOR")),
):
    aprovadas = db.scalars(
        select(AprovacaoPlanejamento)
        .options(ITENS_APROVADOS)
        .order_by(AprovacaoPlanejamento.aprovado_em.desc(), AprovacaoPlanejamento.id_aprovacao.desc())
    )
    return [_resposta_aprovada(aprovacao) for aprovacao in aprovadas]


@router.get("/resumos", response_model=PaginaAprovacoesResponse)
def listar_resumos_aprovacoes(
    pagina: int = Query(default=1, ge=1),
    tamanho_pagina: int = Query(default=50, ge=1, le=50),
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR", "OPERADOR")),
):
    total = db.scalar(select(func.count()).select_from(AprovacaoPlanejamento))
    # A seleção inicial nunca carrega as coleções de ordens na memória.
    aprovadas = db.execute(
        select(AprovacaoPlanejamento, func.count(ItemAprovacaoPlanejamento.ordem_id))
        .outerjoin(ItemAprovacaoPlanejamento,
                   ItemAprovacaoPlanejamento.aprovacao_id == AprovacaoPlanejamento.id_aprovacao)
        .group_by(AprovacaoPlanejamento.id_aprovacao)
        .order_by(AprovacaoPlanejamento.aprovado_em.desc(), AprovacaoPlanejamento.id_aprovacao.desc())
        .offset((pagina - 1) * tamanho_pagina).limit(tamanho_pagina)
    )
    return PaginaAprovacoesResponse(
        pagina=pagina, tamanho_pagina=tamanho_pagina, total=total,
        total_paginas=(total + tamanho_pagina - 1) // tamanho_pagina,
        itens=[ResumoAprovacaoResponse(
            id_aprovacao=aprovacao.id_aprovacao,
            origem="manual" if aprovacao.planejamento_id else "sugerida",
            nome=aprovacao.nome, aprovado_em=aprovacao.aprovado_em, total_ordens=quantidade,
        ) for aprovacao, quantidade in aprovadas],
    )


@router.get("/por-planejamento/{planejamento_id}", response_model=AprovacaoPlanejamentoResponse)
def consultar_aprovacao_do_planejamento(
    planejamento_id: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR", "OPERADOR")),
):
    # Vínculo explícito; não presume que sugestões avulsas pertencem ao plano.
    aprovacao = db.scalar(select(AprovacaoPlanejamento).options(ITENS_APROVADOS)
        .outerjoin(SugestaoPlanejamento, AprovacaoPlanejamento.sugestao_id == SugestaoPlanejamento.id_sugestao)
        .where((AprovacaoPlanejamento.planejamento_id == planejamento_id) |
               (SugestaoPlanejamento.planejamento_id == planejamento_id)))
    if aprovacao is None:
        raise HTTPException(404, "Não existe aprovação vinculada a este planejamento.")
    return _resposta_aprovada(aprovacao)


@router.get("/{aprovacao_id}/indicadores", response_model=IndicadoresExecucaoResponse)
def consultar_indicadores_execucao(
    aprovacao_id: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR", "OPERADOR")),
):
    if db.get(AprovacaoPlanejamento, aprovacao_id) is None:
        raise HTTPException(404, "Planejamento aprovado não encontrado.")
    linhas = db.execute(
        select(ItemAprovacaoPlanejamento.maquina_id, Maquina.codigo, Maquina.nome,
               OrdemProducao.status, func.count())
        .select_from(ItemAprovacaoPlanejamento)
        .join(ItemAprovacaoPlanejamento.ordem)
        .outerjoin(ItemAprovacaoPlanejamento.maquina)
        .where(ItemAprovacaoPlanejamento.aprovacao_id == aprovacao_id)
        .group_by(ItemAprovacaoPlanejamento.maquina_id, Maquina.codigo, Maquina.nome, OrdemProducao.status)
        .order_by(Maquina.codigo, ItemAprovacaoPlanejamento.maquina_id, OrdemProducao.status)
    )
    estados: dict[str, int] = {}
    maquinas: dict[UUID | None, MaquinaExecucaoResponse] = {}
    for maquina_id, codigo, nome, estado, quantidade in linhas:
        estados[estado] = estados.get(estado, 0) + quantidade
        if maquina_id not in maquinas:
            maquinas[maquina_id] = MaquinaExecucaoResponse(maquina_id=maquina_id, codigo=codigo, nome=nome, total=0)
        maquinas[maquina_id].total += quantidade
    return IndicadoresExecucaoResponse(total=sum(estados.values()), estados=estados, maquinas=list(maquinas.values()))


@router.get("/{aprovacao_id}/itens", response_model=PaginaSequenciaAprovadaResponse)
def consultar_sequencia_aprovada(
    aprovacao_id: UUID,
    pagina: int = Query(default=1, ge=1),
    tamanho_pagina: int = Query(default=50, ge=1, le=50),
    status_ordem: str | None = Query(default=None, max_length=20),
    maquina_id: UUID | None = Query(default=None),
    sem_maquina: bool = Query(default=False),
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR", "OPERADOR")),
):
    if db.get(AprovacaoPlanejamento, aprovacao_id) is None:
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
    contagem = select(func.count()).select_from(ItemAprovacaoPlanejamento)
    consulta = select(ItemAprovacaoPlanejamento)
    if status_ordem is not None:
        contagem = contagem.join(ItemAprovacaoPlanejamento.ordem)
        consulta = consulta.join(ItemAprovacaoPlanejamento.ordem)
    total = db.scalar(contagem.where(*filtros))
    itens = db.scalars(
        consulta
        .options(joinedload(ItemAprovacaoPlanejamento.ordem).joinedload(OrdemProducao.produto),
                 joinedload(ItemAprovacaoPlanejamento.maquina))
        .where(*filtros).order_by(ItemAprovacaoPlanejamento.posicao)
        .offset((pagina - 1) * tamanho_pagina).limit(tamanho_pagina)
    ).all()
    return PaginaSequenciaAprovadaResponse(
        id_aprovacao=aprovacao_id, pagina=pagina, tamanho_pagina=tamanho_pagina, total=total,
        total_paginas=(total + tamanho_pagina - 1) // tamanho_pagina, itens=itens,
    )


@router.post(
    "",
    response_model=AprovacaoPlanejamentoResponse,
    status_code=status.HTTP_201_CREATED,
    responses={200: {"description": "Aprovação existente da mesma sequência"}},
)
def aprovar_planejamento(
    response: Response,
    dados: AprovacaoPlanejamentoCreate | None = None,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    if dados is None or dados.origem is None or dados.origem_id is None:
        raise HTTPException(404, SEM_PLANEJAMENTO)

    fonte: Planejamento | SugestaoPlanejamento | None
    if dados.origem == "manual":
        fonte = db.get(Planejamento, dados.origem_id, options=[ITENS_MANUAIS], with_for_update=True)
        campo_origem = AprovacaoPlanejamento.planejamento_id
    else:
        plano_id = db.scalar(select(SugestaoPlanejamento.planejamento_id).where(SugestaoPlanejamento.id_sugestao == dados.origem_id))
        if plano_id is not None and db.get(Planejamento, plano_id, with_for_update=True) is None:
            raise HTTPException(404, SEM_PLANEJAMENTO)
        fonte = db.get(SugestaoPlanejamento, dados.origem_id, options=[ITENS_SUGERIDOS], with_for_update=True)
        campo_origem = AprovacaoPlanejamento.sugestao_id

    if fonte is None or not fonte.itens:
        raise HTTPException(404, SEM_PLANEJAMENTO)

    existente = db.scalar(
        select(AprovacaoPlanejamento).options(ITENS_APROVADOS).where(campo_origem == dados.origem_id)
    )
    if existente is not None:
        response.status_code = status.HTTP_200_OK
        return _resposta_aprovada(existente)

    ordens_ids = [item.ordem_id for item in fonte.itens]
    if dados.ordens_ids is not None and dados.ordens_ids != ordens_ids:
        raise HTTPException(409, "A sequência mudou. Atualize a lista antes de aprovar.")

    # Bloqueia as ordens na mesma ordem em todas as aprovações concorrentes.
    estados = db.scalars(
        select(OrdemProducao.status)
        .where(OrdemProducao.id_ordem.in_(ordens_ids))
        .order_by(OrdemProducao.id_ordem)
        .with_for_update()
    ).all()
    if any(estado != "PENDENTE" for estado in estados):
        raise HTTPException(409, "Somente ordens pendentes podem ser aprovadas.")

    ordem_aprovada = db.scalar(
        select(ItemAprovacaoPlanejamento.ordem_id)
        .where(ItemAprovacaoPlanejamento.ordem_id.in_(ordens_ids))
        .limit(1)
    )
    if ordem_aprovada is not None:
        raise HTTPException(409, ORDENS_JA_APROVADAS)

    if dados.comparacao_sugestao_id is not None:
        comparada = db.get(SugestaoPlanejamento, dados.comparacao_sugestao_id, options=[ITENS_SUGERIDOS])
        plano_id = fonte.id_planejamento if isinstance(fonte, Planejamento) else fonte.planejamento_id
        plano = fonte if isinstance(fonte, Planejamento) else (db.get(Planejamento, plano_id) if plano_id else None)
        if (plano is None or comparada is None or comparada.planejamento_id != plano_id
                or (isinstance(fonte, SugestaoPlanejamento) and fonte.id_sugestao != comparada.id_sugestao)
                or not all(i.maquina_id is not None for i in plano.itens)
                or not all(i.maquina_id is not None for i in comparada.itens)
                or not sugestao_vigente(db, comparada)):
            raise HTTPException(409, "A comparação mudou. Gere ou consulte a sugestão atual antes de aprovar.")

    if isinstance(fonte, SugestaoPlanejamento):
        if not sugestao_vigente(db, fonte):
            raise HTTPException(409, SUGESTAO_INDISPONIVEL)
        vinculos = (
            _vinculos_com_maquinas_ativas()
            .join(OrdemProducao, OrdemProducao.produto_id == produto_maquina.c.id_produto)
            .join(ItemSugestaoPlanejamento, and_(
                ItemSugestaoPlanejamento.ordem_id == OrdemProducao.id_ordem,
                ItemSugestaoPlanejamento.maquina_id == produto_maquina.c.id_maquina,
            ))
            .where(ItemSugestaoPlanejamento.sugestao_id == fonte.id_sugestao)
            # Mantém máquinas e compatibilidades válidas até o commit da aprovação.
            .with_for_update(read=True, of=[Maquina, produto_maquina])
        )
        if len(db.scalars(vinculos).all()) != len(fonte.itens):
            raise HTTPException(409, SUGESTAO_INDISPONIVEL)

    if isinstance(fonte, Planejamento):
        atribuicoes = {i.ordem_id: i.maquina_id for i in fonte.itens if i.maquina_id is not None}
        if atribuicoes and (len(atribuicoes) != len(fonte.itens) or ordens_com_maquina_invalida(db, atribuicoes, bloquear=True)):
            raise HTTPException(409, "Máquinas do planejamento manual inválidas. Atualize o planejamento antes de aprovar.")

    plano_vinculado = db.get(Planejamento, fonte.planejamento_id) if isinstance(fonte, SugestaoPlanejamento) and fonte.planejamento_id else None
    aprovacao = AprovacaoPlanejamento(
        planejamento_id=fonte.id_planejamento if isinstance(fonte, Planejamento) else None,
        sugestao_id=fonte.id_sugestao if isinstance(fonte, SugestaoPlanejamento) else None,
        nome=fonte.nome if isinstance(fonte, Planejamento) else (plano_vinculado.nome if plano_vinculado else "Sequência sugerida"),
        aprovado_por=usuario.id_usuario,
        itens=[
            ItemAprovacaoPlanejamento(
                ordem=item.ordem,
                maquina=item.maquina,
                posicao=item.posicao,
            )
            for item in fonte.itens
        ],
    )
    db.add(aprovacao)
    try:
        db.flush()
        resultado = _resposta_aprovada(aprovacao)
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(409, "Não foi possível registrar a aprovação do planejamento.") from erro

    return resultado
