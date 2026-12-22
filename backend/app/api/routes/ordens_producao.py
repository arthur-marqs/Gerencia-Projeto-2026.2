import json
from datetime import date
from hashlib import sha256
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Response, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_db, require_profiles
from app.models.aprovacao_planejamento import ItemAprovacaoPlanejamento
from app.models.interrupcao_producao import InterrupcaoProducao
from app.models.item_planejamento import ItemPlanejamento
from app.models.sugestao_planejamento import ItemSugestaoPlanejamento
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
    OrdemProducaoEdicao,
    OrdemProducaoResponse,
    OrdemProducaoUpdate,
    ProgramacaoParaInicio,
    TempoRealExecucaoUpdate,
    TEMPO_REAL_OBRIGATORIO,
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
    campos = {
        "codigo": dados.codigo.strip().upper(),
        "produto_id": str(dados.produto_id),
        "quantidade": format(dados.quantidade.normalize(), "f"),
    }
    # Preserva o hash das operações antigas sem dados de planejamento.
    if dados.prazo is not None:
        campos["prazo"] = dados.prazo.isoformat()
    if dados.prioridade is not None:
        campos["prioridade"] = dados.prioridade
    if dados.duracao_estimada_minutos is not None:
        campos["duracao_estimada_minutos"] = dados.duracao_estimada_minutos
    conteudo = json.dumps(campos, sort_keys=True, separators=(",", ":"))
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
            status_code=status.HTTP_409_CONFLICT,
            detail="A ordem desta operação foi excluída. Inicie um novo cadastro.",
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


def _vinculos_ordem(db: Session, ordem_id: UUID) -> list[str]:
    return [nome for modelo, nome in (
        (ItemAprovacaoPlanejamento, "Aprovação"),
        (ItemPlanejamento, "Planejamento"),
        (ItemSugestaoPlanejamento, "Sugestão"),
        (InterrupcaoProducao, "Interrupção"),
    ) if db.scalar(select(modelo.ordem_id).where(modelo.ordem_id == ordem_id).limit(1)) is not None]


@router.get("/vinculos", response_model=dict[UUID, list[str]])
def listar_vinculos_ordens(
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    resultado: dict[UUID, list[str]] = {}
    for modelo, nome in (
        (ItemAprovacaoPlanejamento, "Aprovação"),
        (ItemPlanejamento, "Planejamento"),
        (ItemSugestaoPlanejamento, "Sugestão"),
        (InterrupcaoProducao, "Interrupção"),
    ):
        for ordem_id in db.scalars(select(modelo.ordem_id).distinct()):
            resultado.setdefault(ordem_id, []).append(nome)
    return resultado


def _ordem_editavel(db: Session, ordem_id: UUID, *, verificar_todos_vinculos: bool = True) -> OrdemProducao:
    ordem = db.scalar(select(OrdemProducao).where(OrdemProducao.id_ordem == ordem_id).with_for_update())
    if ordem is None:
        raise HTTPException(404, "Ordem de produção não encontrada.")
    if ordem.status != "PENDENTE" or ordem.iniciado_em is not None or ordem.concluido_em is not None:
        raise HTTPException(409, "Somente ordens pendentes e não iniciadas podem ser alteradas.")
    vinculos = _vinculos_ordem(db, ordem_id)
    if (verificar_todos_vinculos and vinculos) or "Aprovação" in vinculos or "Interrupção" in vinculos:
        raise HTTPException(409, "A ordem possui vínculos de planejamento ou execução e está protegida.")
    return ordem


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

    if dados.prazo is not None and dados.prazo < date.today():
        raise HTTPException(422, "O prazo não pode estar no passado.")

    ordem = OrdemProducao(
        codigo=codigo,
        produto_id=produto.id_produto,
        quantidade=dados.quantidade,
        prazo=dados.prazo,
        prioridade=dados.prioridade,
        duracao_estimada_minutos=dados.duracao_estimada_minutos,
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
    ordem = _ordem_editavel(db, ordem_id, verificar_todos_vinculos=False)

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
    ordem = _ordem_editavel(db, id_ordem, verificar_todos_vinculos=False)

    ordem.prazo = dados.prazo
    ordem.prioridade = dados.prioridade
    try:
        db.commit()
        db.refresh(ordem)
    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)

    return ordem

@router.put("/{id_ordem}/dados", response_model=OrdemProducaoResponse)
def editar_ordem_completa(
    id_ordem: UUID,
    dados: OrdemProducaoEdicao,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    try:
        ordem = _ordem_editavel(db, id_ordem)
        campos = ("codigo", "produto_id", "quantidade", "prazo", "prioridade", "duracao_estimada_minutos")
        if any(getattr(ordem, campo) != getattr(dados.anterior, campo) for campo in campos):
            raise HTTPException(409, "A ordem foi alterada. Feche o formulário e atualize a lista.")
        if (dados.prazo, dados.prioridade) != (ordem.prazo, ordem.prioridade):
            if dados.prazo is None:
                raise HTTPException(422, "O prazo é obrigatório.")
            if dados.prioridade is None:
                raise HTTPException(422, "Uma prioridade válida é obrigatória.")
        if dados.prazo is not None and dados.prazo != ordem.prazo and dados.prazo < date.today():
            raise HTTPException(422, "O prazo não pode estar no passado.")
        if dados.produto_id != ordem.produto_id:
            produto = db.scalar(select(Produto).where(Produto.id_produto == dados.produto_id).with_for_update(read=True))
            if produto is None:
                raise HTTPException(404, "Produto não encontrado.")
            if not produto.ativo:
                raise HTTPException(409, "Selecione um produto ativo.")
        for campo in campos:
            setattr(ordem, campo, getattr(dados, campo))
        db.commit()
        db.refresh(ordem)
        return ordem
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(409, "Não foi possível atualizar a ordem. Confira se o código já existe.") from erro
    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)


@router.delete("/{id_ordem}", status_code=204)
def excluir_ordem(
    id_ordem: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    try:
        ordem = _ordem_editavel(db, id_ordem)
        # Mantém o registro de idempotência: repetir o POST antigo não recria a ordem.
        db.delete(ordem)
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(409, "A ordem possui vínculos e não pode ser excluída.") from erro
    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)
    return Response(status_code=204)


@router.post(
    "/{id_ordem}/iniciar",
    response_model=OrdemProducaoResponse,
)
def iniciar_ordem_producao(
    id_ordem: UUID,
    programacao: ProgramacaoParaInicio | None = Body(default=None, embed=True),
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("OPERADOR")),
):
    aprovada = (
        select(ItemAprovacaoPlanejamento.ordem_id)
        .where(ItemAprovacaoPlanejamento.ordem_id == OrdemProducao.id_ordem)
        .exists()
    )

    try:
        if programacao is not None:
            # O replanejamento usa o mesmo bloqueio antes de alterar a alocação.
            pendente = db.scalar(select(OrdemProducao.id_ordem).where(
                OrdemProducao.id_ordem == id_ordem, OrdemProducao.status == "PENDENTE",
            ).with_for_update())
            if pendente is not None:
                alocacao = db.get(ItemAprovacaoPlanejamento, id_ordem)
                if alocacao is None or (
                    alocacao.aprovacao_id, alocacao.posicao, alocacao.maquina_id
                ) != (programacao.aprovacao_id, programacao.posicao, programacao.maquina_id):
                    raise HTTPException(409, "A programação mudou. Consulte a sequência atualizada antes de iniciar.")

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
                detail="A ordem já foi iniciada ou concluída e não pode ser iniciada novamente. Atualize a consulta antes de tentar novamente.",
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
        # Adquire o bloqueio antes de avaliar clock_timestamp() no UPDATE.
        # Assim, uma interrupção que já possui FOR SHARE termina antes da conclusão.
        db.execute(
            select(OrdemProducao.id_ordem)
            .where(OrdemProducao.id_ordem == id_ordem)
            .with_for_update()
        ).scalar_one_or_none()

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
            detail="A ordem nao esta em execucao e nao pode ser finalizada. Atualize a consulta antes de tentar novamente.",
        )

    except SQLAlchemyError as erro:
        _falha_persistencia(db, erro)


@router.patch("/{id_ordem}/tempo-real", response_model=OrdemProducaoResponse)
def registrar_tempo_real_execucao(
    id_ordem: UUID,
    dados: TempoRealExecucaoUpdate | None = None,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("OPERADOR")),
):
    if dados is None:
        raise HTTPException(422, TEMPO_REAL_OBRIGATORIO)

    try:
        # Um único UPDATE condicional garante que duas gravações com a mesma
        # versão não sobrescrevam silenciosamente uma à outra no PostgreSQL.
        ordem = db.execute(
            update(OrdemProducao)
            .where(
                OrdemProducao.id_ordem == id_ordem,
                OrdemProducao.status.in_(("EM_EXECUCAO", "CONCLUIDA")),
                OrdemProducao.iniciado_em.is_not(None),
                OrdemProducao.versao_tempo_real == dados.versao_tempo_real,
            )
            .values(
                tempo_real_execucao_minutos=dados.tempo_real_execucao_minutos,
                versao_tempo_real=OrdemProducao.versao_tempo_real + 1,
            )
            .returning(OrdemProducao)
        ).scalar_one_or_none()
        if ordem is not None:
            # Materializa a resposta da própria gravação antes de liberar o bloqueio.
            resposta = OrdemProducaoResponse.model_validate(ordem)
            db.commit()
            return resposta

        db.rollback()
        ordem = db.get(OrdemProducao, id_ordem)
        if ordem is None:
            raise HTTPException(404, "Ordem de produção não encontrada.")
        if ordem.status == "PENDENTE" or ordem.iniciado_em is None:
            raise HTTPException(409, "A ordem ainda não foi iniciada. Inicie a execução para registrar o tempo real.")
        if ordem.status not in {"EM_EXECUCAO", "CONCLUIDA"}:
            raise HTTPException(409, "Registre o tempo real somente em ordens iniciadas ou concluídas.")
        raise HTTPException(409, "O tempo real foi alterado. Atualize a consulta antes de tentar novamente.")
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
            raise HTTPException(409, "A ordem de produção não está em execução. Atualize a consulta antes de tentar novamente.")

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
