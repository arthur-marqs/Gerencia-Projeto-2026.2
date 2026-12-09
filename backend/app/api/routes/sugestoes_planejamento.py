from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.api.deps import get_db, require_profiles
from app.models.item_planejamento import ItemPlanejamento
from app.models.aprovacao_planejamento import ItemAprovacaoPlanejamento
from app.services.vinculos_planejamento import assinatura_plano, ultima_sugestao, sugestao_vigente
from app.models.ordem_producao import OrdemProducao
from app.models.planejamento import Planejamento
from app.models.produto import Produto
from app.models.sugestao_planejamento import ItemSugestaoPlanejamento, SugestaoPlanejamento
from app.models.tempo_setup_familia import TempoSetupFamilia
from app.models.usuario import Usuario
from app.services.maquinas_planejamento import ordens_com_maquina_invalida
from app.schemas.planejamento import (
    ComparacaoPlanejamentoResponse,
    ComparacaoSetupResponse,
    SugestaoPlanejamentoCreate,
    SugestaoPlanejamentoResponse,
)
from app.services.distribuicao_maquinas import (
    distribuir_ordens,
    redistribuir_com_setups_cadastrados,
)
from app.services.sequenciamento import DadosSequenciamento
from app.services.indicadores_planejamento import simular_alternativa, recomendar
from app.services.sequenciamento_maquinas import (
    calcular_setup_por_maquina,
    sugerir_sequencia_por_maquina,
)

router = APIRouter()


def _carregar_tempos_setup(
    db: Session, familias: list[UUID],
) -> dict[tuple[UUID, UUID], int]:
    return {
        (origem, destino): minutos
        for origem, destino, minutos in db.execute(
            select(
                TempoSetupFamilia.familia_origem_id,
                TempoSetupFamilia.familia_destino_id,
                TempoSetupFamilia.tempo_setup_minutos,
            ).where(
                TempoSetupFamilia.familia_origem_id.in_(familias),
                TempoSetupFamilia.familia_destino_id.in_(familias),
            )
        )
    }


@router.post(
    "/sugestoes",
    response_model=SugestaoPlanejamentoResponse,
    status_code=status.HTTP_201_CREATED,
)
def gerar_sugestao(
    dados: SugestaoPlanejamentoCreate,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    if not dados.ordens_ids:
        raise HTTPException(422, "Selecione pelo menos uma ordem para gerar a sugestão.")
    if len(dados.ordens_ids) != len(set(dados.ordens_ids)):
        raise HTTPException(422, "Cada ordem pode ser selecionada apenas uma vez.")

    assinatura = None
    geracao = None
    if dados.planejamento_id is not None:
        plano = db.get(Planejamento, dados.planejamento_id, with_for_update=True)
        if plano is None:
            raise HTTPException(404, "Planejamento não encontrado.")
        if dados.ordens_ids != [i.ordem_id for i in plano.itens]:
            raise HTTPException(409, "O planejamento mudou. Atualize a lista antes de gerar.")
        # Mesmo ordenamento de locks usado na aprovação/edição.
        list(db.scalars(select(OrdemProducao.id_ordem).where(OrdemProducao.id_ordem.in_(dados.ordens_ids)).order_by(OrdemProducao.id_ordem).with_for_update()))
        if db.scalar(select(ItemAprovacaoPlanejamento.ordem_id).where(ItemAprovacaoPlanejamento.ordem_id.in_(dados.ordens_ids)).limit(1)) is not None:
            raise HTTPException(409, "O planejamento possui ordens aprovadas.")
        anterior = ultima_sugestao(db, plano.id_planejamento)
        geracao = (anterior.geracao if anterior else 0) + 1
        assinatura = assinatura_plano(db, plano.id_planejamento)

    ordens = {
        ordem.id_ordem: ordem
        for ordem in db.scalars(
            select(OrdemProducao)
            .options(
                joinedload(OrdemProducao.produto).joinedload(Produto.family),
                joinedload(OrdemProducao.produto).selectinload(
                    Produto.maquinas_compativeis
                ),
            )
            .where(OrdemProducao.id_ordem.in_(dados.ordens_ids))
        )
    }
    if len(ordens) != len(dados.ordens_ids):
        raise HTTPException(404, "Uma ou mais ordens de produção não foram encontradas.")
    if any(ordem.status != "PENDENTE" for ordem in ordens.values()):
        raise HTTPException(422, "Somente ordens pendentes podem ser planejadas.")


    familias_por_ordem: dict[UUID, UUID] = {}
    codigos_familias: dict[UUID, str] = {}
    maquinas_por_ordem: dict[UUID, dict[UUID, str]] = {}
    pendencias = []

    for ordem_id in dados.ordens_ids:
        ordem = ordens[ordem_id]
        produto = ordem.produto

        if produto.family is None:
            pendencias.append(
                f"A ordem {ordem.codigo} usa o produto {produto.codigo} "
                f"({produto.nome}), que está sem família associada."
            )
        else:
            familia_id = UUID(str(produto.family.id))
            familias_por_ordem[ordem_id] = familia_id
            codigos_familias[familia_id] = produto.family.code

        maquinas = {
            UUID(str(maquina.id_maquina)): maquina.codigo
            for maquina in produto.maquinas_compativeis
            if maquina.ativo
        }

        if not maquinas:
            pendencias.append(
                f"A ordem {ordem.codigo} usa o produto {produto.codigo} "
                f"({produto.nome}), que não possui máquina compatível ativa."
            )
        else:
            maquinas_por_ordem[ordem_id] = maquinas

    distribuicao = distribuir_ordens(maquinas_por_ordem)

    familias_por_maquina: dict[UUID, list[UUID]] = {}

    for ordem_id, maquina_id in distribuicao.items():
        if ordem_id not in familias_por_ordem:
            continue

        familia_id = familias_por_ordem[ordem_id]
        familias = familias_por_maquina.setdefault(maquina_id, [])

        if familia_id not in familias:
            familias.append(familia_id)

    pares_necessarios = dict.fromkeys(
        (origem, destino)
        for familias in familias_por_maquina.values()
        for origem in familias
        for destino in familias
        if origem != destino
    )

    tempos: dict[tuple[UUID, UUID], int] = {}

    if pares_necessarios:
        tempos = _carregar_tempos_setup(db, list(codigos_familias))

        setups_ausentes = [par for par in pares_necessarios if par not in tempos]
        if setups_ausentes and not pendencias:
            alternativa = redistribuir_com_setups_cadastrados(
                maquinas_por_ordem, familias_por_ordem, tempos,
            )
            if alternativa is not None:
                distribuicao = alternativa
                setups_ausentes = []

        pendencias.extend(
            f"Tempo de setup de {codigos_familias[origem]} "
            f"→ {codigos_familias[destino]} sem cadastro."
            for origem, destino in setups_ausentes
        )

    dados_por_ordem: dict[UUID, DadosSequenciamento] | None = None

    considera_urgencia = any(
        ordem.prazo is not None or ordem.prioridade is not None
        for ordem in ordens.values()
    )

    if considera_urgencia:
        dados_por_ordem = {}

        for ordem_id in dados.ordens_ids:
            ordem = ordens[ordem_id]

            prazo = ordem.prazo
            prioridade = ordem.prioridade
            duracao = ordem.duracao_estimada_minutos

            if prazo is None or prioridade is None or duracao is None:
                campos_ausentes = []

                if prazo is None:
                    campos_ausentes.append("prazo")

                if prioridade is None:
                    campos_ausentes.append("prioridade")

                if duracao is None:
                    campos_ausentes.append("duração estimada")

                pendencias.append(
                    f"A ordem {ordem.codigo} está sem: "
                    f"{', '.join(campos_ausentes)}."
                )
                continue

            dados_por_ordem[ordem_id] = DadosSequenciamento(
                prazo=prazo,
                prioridade=prioridade,
                duracao_estimada_minutos=duracao,
            )

    if pendencias:
        raise HTTPException(422, "\n".join(pendencias))

    sequencia, setups, total_original = sugerir_sequencia_por_maquina(
        familias_por_ordem,
        distribuicao,
        tempos,
        dados_por_ordem=dados_por_ordem,
        inicio=datetime.now(ZoneInfo("America/Recife")),
    )

    posicoes_originais = {
        ordem_id: posicao for posicao, ordem_id in enumerate(dados.ordens_ids, start=1)
    }
    if dados.planejamento_id is not None and assinatura != assinatura_plano(db, dados.planejamento_id):
        raise HTTPException(409, "Os cadastros mudaram durante a geração. Gere novamente.")
    sugestao = SugestaoPlanejamento(
        planejamento_id=dados.planejamento_id,
        geracao=geracao,
        assinatura=assinatura,
        criado_por=usuario.id_usuario,
        tempo_setup_original_minutos=total_original,
        tempo_setup_total_minutos=sum(setups),
        itens=[
            ItemSugestaoPlanejamento(
                ordem_id=ordem_id,
                maquina_id=distribuicao[ordem_id],
                posicao=posicao,
                posicao_original=posicoes_originais[ordem_id],
                setup_minutos=setup,
            )
            for posicao, (ordem_id, setup) in enumerate(zip(sequencia, setups, strict=True), start=1)
        ],
    )
    db.add(sugestao)
    try:
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(409, "Não foi possível salvar a sequência sugerida.") from erro
    return sugestao


@router.get("/sugestoes/{id_sugestao}", response_model=SugestaoPlanejamentoResponse)
def consultar_sugestao(
    id_sugestao: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    sugestao = db.get(SugestaoPlanejamento, id_sugestao, options=[selectinload(SugestaoPlanejamento.itens)])
    if sugestao is None:
        raise HTTPException(404, "Sugestão não encontrada.")
    return sugestao


@router.get("/{id_planejamento}/sugestao", response_model=SugestaoPlanejamentoResponse)
def consultar_sugestao_do_planejamento(
    id_planejamento: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    plano = db.get(Planejamento, id_planejamento, options=[selectinload(Planejamento.itens)])
    if plano is None:
        raise HTTPException(404, "Planejamento não encontrado.")
    return _sugestao_do_plano(db, plano)


def _sugestao_do_plano(db: Session, plano: Planejamento) -> SugestaoPlanejamento:
    sugestao = ultima_sugestao(db, plano.id_planejamento)
    if sugestao is not None:
        if not sugestao_vigente(db, sugestao):
            raise HTTPException(409, "Sugestão desatualizada. Gere uma nova alternativa para este planejamento.")
        return sugestao
    # Compatibilidade US13: planos sem atribuição manual ainda consultam sugestões avulsas.
    # Não grava nem presume vínculo definitivo, e nunca escolhe sugestões de outros planos.
    if not any(i.maquina_id is not None for i in plano.itens):
        sugestao = _buscar_sugestao_para_ordens(db, [i.ordem_id for i in plano.itens])
        if sugestao is not None:
            return sugestao
    raise HTTPException(404, "Gere uma sequência sugerida para este planejamento antes de comparar.")


def _buscar_sugestao_para_ordens(
    db: Session, ordens_ids: list[UUID],
) -> SugestaoPlanejamento | None:
    sugestoes_com_todas_as_ordens = (
        select(ItemSugestaoPlanejamento.sugestao_id)
        .where(ItemSugestaoPlanejamento.ordem_id.in_(ordens_ids))
        .group_by(ItemSugestaoPlanejamento.sugestao_id)
        .having(func.count() == len(ordens_ids))
    )
    return db.scalar(
        select(SugestaoPlanejamento)
        .options(selectinload(SugestaoPlanejamento.itens))
        .where(
            SugestaoPlanejamento.planejamento_id.is_(None),
            SugestaoPlanejamento.id_sugestao.in_(sugestoes_com_todas_as_ordens),
            ~SugestaoPlanejamento.itens.any(ItemSugestaoPlanejamento.ordem_id.not_in(ordens_ids)),
        )
        .order_by(SugestaoPlanejamento.criado_em.desc(), SugestaoPlanejamento.id_sugestao.desc())
        .limit(1)
    )


def _comparar_setups(
    db: Session, manual: list[UUID], sugestao: SugestaoPlanejamento,
    maquinas_manuais: dict[UUID, UUID] | None = None,
) -> ComparacaoSetupResponse | None:
    original = [
        item.ordem_id
        for item in sorted(sugestao.itens, key=lambda item: item.posicao_original)
    ]
    if maquinas_manuais is None and manual == original:
        total_manual = sugestao.tempo_setup_original_minutos
        total_sugerido = sugestao.tempo_setup_total_minutos
        return ComparacaoSetupResponse(
            manual_minutos=total_manual,
            sugerido_minutos=total_sugerido,
            diferenca_minutos=total_sugerido - total_manual,
            referencia="registrado",
        )

    familias_por_ordem = {
        ordem: familia
        for ordem, familia in db.execute(
            select(OrdemProducao.id_ordem, Produto.family_id)
            .join(OrdemProducao.produto)
            .where(OrdemProducao.id_ordem.in_(manual), Produto.family_id.is_not(None))
        )
    }
    if len(familias_por_ordem) != len(manual):
        return None

    maquinas_por_ordem = {item.ordem_id: item.maquina_id for item in sugestao.itens}
    sugerida = [item.ordem_id for item in sorted(sugestao.itens, key=lambda i: i.posicao)]
    if maquinas_manuais is not None:
        if (set(maquinas_manuais) != set(manual) or any(m is None for m in maquinas_por_ordem.values())
                or ordens_com_maquina_invalida(db, maquinas_manuais)
                or ordens_com_maquina_invalida(db, {o: m for o, m in maquinas_por_ordem.items() if m is not None})):
            return None
    tempos = _carregar_tempos_setup(db, list(set(familias_por_ordem.values())))
    try:
        total_manual = calcular_setup_por_maquina(
            manual, familias_por_ordem, maquinas_manuais if maquinas_manuais is not None else maquinas_por_ordem, tempos,
        )
        total_sugerido = calcular_setup_por_maquina(
            sugerida, familias_por_ordem, maquinas_por_ordem, tempos,
        )
    except KeyError:
        return None
    return ComparacaoSetupResponse(
        manual_minutos=total_manual,
        sugerido_minutos=total_sugerido,
        diferenca_minutos=total_sugerido - total_manual,
        referencia="atual",
    )


def _indicadores_comparacao(db: Session, planejamento: Planejamento, sugestao: SugestaoPlanejamento, setup: ComparacaoSetupResponse | None) -> dict | None:
    # Planos legados não têm atribuições manuais reais. Não inventar cargas.
    if setup is None or setup.referencia != "atual" or not all(i.maquina_id is not None for i in planejamento.itens):
        return None
    manual = [i.ordem_id for i in sorted(planejamento.itens, key=lambda i: i.posicao)]
    sugerida = [i.ordem_id for i in sorted(sugestao.itens, key=lambda i: i.posicao)]
    maquinas_m = {i.ordem_id: i.maquina_id for i in planejamento.itens if i.maquina_id is not None}
    maquinas_s = {i.ordem_id: i.maquina_id for i in sugestao.itens if i.maquina_id is not None}
    if set(manual) != set(sugerida) or set(sugerida) != set(maquinas_s):
        return None
    dados = {}
    familias = {}
    for ordem, familia, prazo, prioridade, duracao in db.execute(
        select(OrdemProducao.id_ordem, Produto.family_id, OrdemProducao.prazo,
               OrdemProducao.prioridade, OrdemProducao.duracao_estimada_minutos)
        .join(OrdemProducao.produto).where(OrdemProducao.id_ordem.in_(manual))
    ):
        if familia is None or prazo is None or prioridade not in ("Alta", "Média", "Baixa") or duracao is None:
            return None
        familias[ordem] = familia
        dados[ordem] = DadosSequenciamento(prazo, prioridade, duracao)
    if set(dados) != set(manual):
        return None
    tempos = _carregar_tempos_setup(db, list(set(familias.values())))
    inicio = datetime.now(ZoneInfo("America/Recife"))
    try:
        m = simular_alternativa(manual, maquinas_m, familias, tempos, dados, inicio)
        s = simular_alternativa(sugerida, maquinas_s, familias, tempos, dados, inicio)
    except (KeyError, ValueError, OverflowError):
        return None
    # Não publicar indicadores incompatíveis com o setup devolvido pela comparação.
    if m["setup_minutos"] != setup.manual_minutos or s["setup_minutos"] != setup.sugerido_minutos:
        return None
    if sugestao.planejamento_id is not None and not sugestao_vigente(db, sugestao):
        raise HTTPException(409, "Sugestão desatualizada. Gere uma nova alternativa para este planejamento.")
    return {"inicio_simulacao": inicio, "manual": m, "sugerida": s, "recomendacao": recomendar(m, s)}


@router.get("/{id_planejamento}/comparacao", response_model=ComparacaoPlanejamentoResponse)
def comparar_planejamento(
    id_planejamento: UUID,
    db: Session = Depends(get_db),
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    planejamento = db.get(
        Planejamento, id_planejamento, options=[selectinload(Planejamento.itens)],
    )
    if planejamento is None:
        raise HTTPException(404, "Planejamento não encontrado.")

    manual = [item.ordem_id for item in planejamento.itens]
    sugestao = _sugestao_do_plano(db, planejamento)

    setup = _comparar_setups(
        db, manual, sugestao,
        {i.ordem_id: i.maquina_id for i in planejamento.itens if i.maquina_id is not None}
        if any(i.maquina_id is not None for i in planejamento.itens) else None,
    )
    return {
        "planejamento": planejamento,
        "sugestao": sugestao,
        "setup": setup,
        "indicadores": _indicadores_comparacao(db, planejamento, sugestao, setup),
    }
