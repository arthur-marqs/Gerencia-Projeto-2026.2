import json
from hashlib import sha256
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_db, require_profiles
from app.models.aprovacao_planejamento import ItemAprovacaoPlanejamento
from app.models.interrupcao_producao import InterrupcaoProducao
from app.models.ordem_producao import OrdemProducao
from app.models.ordem_producao_operacao import OrdemProducaoOperacao
from app.models.produto import Produto
from app.models.usuario import Usuario
from app.schemas.interrupcao_producao import (
    MOTIVO_OBRIGATORIO,
    InterrupcaoProducaoCreate,
    InterrupcaoProducaoResponse,
)
from app.schemas.ordem_producao import (
    DuracaoEstimadaUpdate,
    OrdemProducaoCreate,
    OrdemProducaoResponse,
    OrdemProducaoUpdate,
)


router = APIRouter()


MENSAGEM_FALHA_PERSISTENCIA = (
    "Não foi possível confirmar a gravação dos dados de produção. "
    "Atualize a consulta antes de tentar novamente."
)


def _falha_persistencia(db: Session, erro: SQLAlchemyError) -> None:
    """Interrompe a operação e informa uma falha de persistência ao cliente."""
    try:
        db.rollback()
    except SQLAlchemyError:
        # A conexão pode já estar indisponível. O fechamento da sessão ocorre
        # na dependência get_db e libera/descarta a conexão problemática.
        pass

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=MENSAGEM_FALHA_PERSISTENCIA,
    ) from erro


def _hash_conteudo(dados: OrdemProducaoCreate) -> str:
    conteudo = json.dumps(
        {
            "codigo": dados.codigo.strip().upper(),
            "produto_id": str(dados.produto_id),
            "quantidade": format(dados.quantidade.normalize(), "f"),
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return sha256(conteudo.encode("utf-8")).hexdigest()


def _buscar_ordem_reutilizada(
    db: Session,
    usuario_id: UUID,
    chave: UUID,
    hash_conteudo: str,
) -> OrdemProducao | None:
    operacao = db.scalar(
        select(OrdemProducaoOperacao)
        .options(joinedload(OrdemProducaoOperacao.ordem))
        .where(
            OrdemProducaoOperacao.usuario_id == usuario_id,
            OrdemProducaoOperacao.chave == chave,
        )
    )
    if operacao is None:
        return None

    if operacao.hash_conteudo != hash_conteudo:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A chave de idempotência já foi utilizada com outro conteúdo.",
        )
    if operacao.ordem is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="A operação de cadastro não possui uma ordem associada.",
        )

    return operacao.ordem


@router.get("", response_model=list[OrdemProducaoResponse])
def listar_ordens_producao(
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    return db.scalars(
        select(OrdemProducao)
        .options(joinedload(OrdemProducao.produto))
        .order_by(OrdemProducao.criado_em.desc(), OrdemProducao.codigo)
    ).all()


@router.get("/{id_ordem}", response_model=OrdemProducaoResponse)
def consultar_ordem_producao(
    id_ordem: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    ordem = db.get(OrdemProducao, id_ordem)
    if ordem is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ordem de produção não encontrada.",
        )
    return ordem


@router.post(
    "",
    response_model=OrdemProducaoResponse,
    status_code=status.HTTP_201_CREATED,
)
def cadastrar_ordem_producao(
    dados: OrdemProducaoCreate,
    response: Response,
    idempotency_key: UUID = Header(alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    codigo = dados.codigo.strip().upper()
    hash_conteudo = _hash_conteudo(dados)
    ordem_reutilizada = _buscar_ordem_reutilizada(
        db,
        usuario.id_usuario,
        idempotency_key,
        hash_conteudo,
    )
    if ordem_reutilizada is not None:
        response.status_code = status.HTTP_200_OK
        return ordem_reutilizada

    ordem_existente = db.scalar(
        select(OrdemProducao).where(OrdemProducao.codigo == codigo)
    )
    if ordem_existente is not None:
        # Outra requisicao pode ter concluido a mesma operacao entre as consultas.
        ordem_reutilizada = _buscar_ordem_reutilizada(
            db,
            usuario.id_usuario,
            idempotency_key,
            hash_conteudo,
        )
        if ordem_reutilizada is not None:
            response.status_code = status.HTTP_200_OK
            return ordem_reutilizada
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe uma ordem de produção com este código.",
        )

    produto = db.get(Produto, dados.produto_id)
    if produto is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Produto não encontrado.",
        )
    if not produto.ativo:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Produto inativo não pode ser utilizado em uma nova ordem.",
        )

    ordem = OrdemProducao(
        codigo=codigo,
        produto_id=produto.id_produto,
        quantidade=dados.quantidade,
        criado_por=usuario.id_usuario,
    )
    operacao = OrdemProducaoOperacao(
        usuario_id=usuario.id_usuario,
        chave=idempotency_key,
        hash_conteudo=hash_conteudo,
    )
    db.add(operacao)

    try:
        db.flush()
    except IntegrityError as erro:
        db.rollback()
        ordem_reutilizada = _buscar_ordem_reutilizada(
            db,
            usuario.id_usuario,
            idempotency_key,
            hash_conteudo,
        )
        if ordem_reutilizada is not None:
            response.status_code = status.HTTP_200_OK
            return ordem_reutilizada
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não foi possível cadastrar a ordem de produção.",
        ) from erro
    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)

    ordem.operacao_id = operacao.id_operacao
    db.add(ordem)

    try:
        db.commit()
        db.refresh(ordem)
    except IntegrityError as erro:
        db.rollback()
        ordem_reutilizada = _buscar_ordem_reutilizada(
            db,
            usuario.id_usuario,
            idempotency_key,
            hash_conteudo,
        )
        if ordem_reutilizada is not None:
            response.status_code = status.HTTP_200_OK
            return ordem_reutilizada
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não foi possível cadastrar a ordem de produção.",
        ) from erro
    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)

    return ordem

@router.patch(
    "/{ordem_id}/duracao-estimada",
    response_model=OrdemProducaoResponse,
)
def atualizar_duracao_estimada(
    ordem_id: UUID,
    dados: DuracaoEstimadaUpdate,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    ordem = db.get(OrdemProducao, ordem_id)
    if ordem is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ordem de produção não encontrada.",
        )

    ordem.duracao_estimada_minutos = dados.duracao_estimada_minutos
    try:
        db.commit()
        db.refresh(ordem)
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "A duração estimada é inválida. Informe um número inteiro de minutos maior que zero."
            ),
        ) from erro
    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)

    return ordem


@router.put("/{id_ordem}", response_model=OrdemProducaoResponse)
def atualizar_prazo_prioridade_ordem(
    id_ordem: UUID,
    dados: OrdemProducaoUpdate,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    ordem = db.get(OrdemProducao, id_ordem)
    if ordem is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ordem de produção não encontrada.",
        )

    ordem.prazo = dados.prazo
    ordem.prioridade = dados.prioridade
    try:
        db.commit()
        db.refresh(ordem)
    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)

    return ordem

@router.post(
    "/{id_ordem}/iniciar",
    response_model=OrdemProducaoResponse,
)
def iniciar_ordem_producao(
    id_ordem: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("OPERADOR")),
):
    aprovada = (
        select(ItemAprovacaoPlanejamento.ordem_id)
        .where(ItemAprovacaoPlanejamento.ordem_id == OrdemProducao.id_ordem)
        .exists()
    )

    try:
        ordem_atualizada = db.execute(
            update(OrdemProducao)
            .where(
                OrdemProducao.id_ordem == id_ordem,
                OrdemProducao.status == "PENDENTE",
                OrdemProducao.iniciado_em.is_(None),
                aprovada,
            )
            .values(
                status="EM_EXECUCAO",
                iniciado_em=func.now(),
            )
            .returning(OrdemProducao.id_ordem)
        ).scalar_one_or_none()

        if ordem_atualizada is not None:
            db.commit()
            db.expire_all()
            ordem = db.get(OrdemProducao, id_ordem)
            if ordem is None:
                raise HTTPException(
                    status_code=500,
                    detail="Ordem iniciada, mas não foi possível recuperar seus dados.",
                )
            return ordem

        db.rollback()

        ordem = db.get(OrdemProducao, id_ordem)

        if ordem is None:
            raise HTTPException(
                status_code=404,
                detail="Ordem de produção não encontrada.",
            )

        if (
            ordem.iniciado_em is not None
            or ordem.status in {"EM_EXECUCAO", "EM_PRODUCAO", "CONCLUIDA"}
        ):
            raise HTTPException(
                status_code=409,
                detail="A ordem já foi iniciada ou concluída e não pode ser iniciada novamente.",
            )

        raise HTTPException(
            status_code=409,
            detail="A ordem de produção não está disponível para execução.",
        )

    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)

@router.post(
    "/{id_ordem}/finalizar",
    response_model=OrdemProducaoResponse,
)
def finalizar_ordem_producao(
    id_ordem: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("OPERADOR")),
):
    try:
        ordem_atualizada = db.execute(
            update(OrdemProducao)
            .where(
                OrdemProducao.id_ordem == id_ordem,
                OrdemProducao.status == "EM_EXECUCAO",
                OrdemProducao.iniciado_em.is_not(None),
                OrdemProducao.concluido_em.is_(None),
            )
            .values(
                status="CONCLUIDA",
                concluido_em=func.clock_timestamp(),
            )
            .returning(OrdemProducao.id_ordem)
        ).scalar_one_or_none()

        if ordem_atualizada is not None:
            db.commit()
            db.expire_all()
            ordem = db.get(OrdemProducao, id_ordem)

            if ordem is None:
                raise HTTPException(
                    status_code=500,
                    detail="Ordem finalizada, mas nao foi possivel recuperar seus dados.",
                )

            return ordem

        db.rollback()
        ordem = db.get(OrdemProducao, id_ordem)

        if ordem is None:
            raise HTTPException(
                status_code=404,
                detail="Ordem de producao nao encontrada.",
            )

        raise HTTPException(
            status_code=409,
            detail="A ordem nao esta em execucao e nao pode ser finalizada.",
        )

    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)


@router.post(
    "/{id_ordem}/interrupcoes",
    response_model=InterrupcaoProducaoResponse,
    status_code=status.HTTP_201_CREATED,
)
def registrar_interrupcao(
    id_ordem: UUID,
    dados: InterrupcaoProducaoCreate | None = None,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("OPERADOR")),
):
    if dados is None:
        raise HTTPException(422, MOTIVO_OBRIGATORIO)

    try:
        # Mantém a ordem em execução até a gravação, mesmo com uma finalização concorrente.
        ordem = db.scalar(
            select(OrdemProducao).where(OrdemProducao.id_ordem == id_ordem).with_for_update(read=True)
        )
        if ordem is None:
            raise HTTPException(404, "Ordem de produção não encontrada.")
        if ordem.status != "EM_EXECUCAO" or ordem.iniciado_em is None or ordem.concluido_em is not None:
            raise HTTPException(409, "A ordem de produção não está em execução.")

        interrupcao = InterrupcaoProducao(ordem_id=id_ordem, motivo=dados.motivo)
        db.add(interrupcao)
        db.flush()
        resposta = InterrupcaoProducaoResponse.model_validate(interrupcao)
        db.commit()
        return resposta
    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)


@router.get("/{id_ordem}/interrupcoes", response_model=list[InterrupcaoProducaoResponse])
def listar_interrupcoes(
    id_ordem: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("OPERADOR")),
):
    if db.get(OrdemProducao, id_ordem) is None:
        raise HTTPException(404, "Ordem de produção não encontrada.")

    return db.scalars(
        select(InterrupcaoProducao)
        .where(InterrupcaoProducao.ordem_id == id_ordem)
        .order_by(InterrupcaoProducao.registrado_em, InterrupcaoProducao.id_interrupcao)
    ).all()
