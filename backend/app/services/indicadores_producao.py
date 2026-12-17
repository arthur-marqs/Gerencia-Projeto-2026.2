"""Consolidação de previsões registradas e resultados reais de produção."""

from datetime import date

from sqlalchemy import Date, cast, func, select
from sqlalchemy.orm import Session

from app.models.aprovacao_planejamento import AprovacaoPlanejamento
from app.models.ordem_producao import OrdemProducao
from app.models.sugestao_planejamento import SugestaoPlanejamento
from app.schemas.indicadores import (
    IndicadoresPrazosResponse, IndicadoresResponse, IndicadoresSetupResponse,
)

FUSO = "America/Recife"


def _data_local(coluna):
    return cast(func.timezone(FUSO, coluna), Date)


def _filtrar_periodo(consulta, coluna, inicio: date | None, fim: date | None):
    data_local = _data_local(coluna)
    if inicio is not None:
        consulta = consulta.where(data_local >= inicio)
    if fim is not None:
        consulta = consulta.where(data_local <= fim)
    return consulta


def percentual(numerador: int, denominador: int) -> float | None:
    return round(numerador * 100 / denominador, 2) if denominador > 0 else None


def _consultar_setup(db: Session, inicio: date | None, fim: date | None) -> IndicadoresSetupResponse:
    s = SugestaoPlanejamento
    a = AprovacaoPlanejamento

    # Cada planejamento entra uma vez. A versão escolhida é a última geração
    # registrada dentro do período, sem reavaliar o catálogo atual.
    # Sugestões avulsas não identificam um planejamento de forma inequívoca.
    geracoes = _filtrar_periodo(
        select(
            s.tempo_setup_manual_minutos.label("manual"),
            s.tempo_setup_total_minutos.label("sugerido"),
            func.row_number().over(
                partition_by=s.planejamento_id, order_by=s.geracao.desc(),
            ).label("numero"),
        ).where(s.planejamento_id.is_not(None)),
        s.criado_em, inicio, fim,
    ).subquery()
    manual = geracoes.c.manual
    sugerido = geracoes.c.sugerido
    total, comparaveis, soma_manual, soma_sugerido, soma_sugerido_comparavel = db.execute(
        select(
            func.count(),
            func.count(manual),
            func.sum(manual),
            func.sum(sugerido),
            func.sum(sugerido).filter(manual.is_not(None)),
        ).where(geracoes.c.numero == 1)
    ).one()
    manual_minutos = int(soma_manual) if soma_manual is not None else None
    sugerido_minutos = int(soma_sugerido) if soma_sugerido is not None else None
    sugerido_comparavel = int(soma_sugerido_comparavel) if soma_sugerido_comparavel is not None else None
    diferenca = (
        manual_minutos - sugerido_comparavel
        if manual_minutos is not None and sugerido_comparavel is not None else None
    )

    # Aprovações sugeridas antigas ainda apontam para a previsão persistida
    # da própria sugestão. Aprovações manuais sem snapshot permanecem nulas.
    setup_aprovado = func.coalesce(a.tempo_setup_previsto_minutos, s.tempo_setup_total_minutos)
    total_aprovacoes, com_setup, soma_aprovada = db.execute(_filtrar_periodo(
        select(func.count(), func.count(setup_aprovado), func.sum(setup_aprovado))
        .select_from(a)
        .outerjoin(s, a.sugestao_id == s.id_sugestao),
        a.aprovado_em, inicio, fim,
    )).one()

    return IndicadoresSetupResponse(
        planejamentos_com_sugestao=total,
        planejamentos_comparaveis=comparaveis,
        aprovacoes_total=total_aprovacoes,
        aprovacoes_com_setup=com_setup,
        manual_minutos=manual_minutos,
        sugerido_minutos=sugerido_minutos,
        sugerido_comparavel_minutos=sugerido_comparavel,
        aprovado_minutos=int(soma_aprovada) if soma_aprovada is not None else None,
        diferenca_minutos=diferenca,
        reducao_percentual=percentual(diferenca, manual_minutos)
        if diferenca is not None and manual_minutos is not None else None,
    )


def _consultar_prazos(db: Session, inicio: date | None, fim: date | None) -> IndicadoresPrazosResponse:
    o = OrdemProducao
    conclusao = _data_local(o.concluido_em)
    total, dentro, atraso, sem_prazo, sem_conclusao = db.execute(_filtrar_periodo(
        select(
            func.count(),
            func.count().filter(conclusao <= o.prazo),
            func.count().filter(conclusao > o.prazo),
            func.count().filter(o.prazo.is_(None)),
            func.count().filter(o.prazo.is_not(None), o.concluido_em.is_(None)),
        ).select_from(o).where(o.status == "CONCLUIDA"),
        o.concluido_em, inicio, fim,
    )).one()
    avaliavel = dentro + atraso
    return IndicadoresPrazosResponse(
        total_concluidas=total,
        dentro_prazo=dentro,
        com_atraso=atraso,
        sem_prazo=sem_prazo,
        sem_data_conclusao=sem_conclusao,
        total_avaliavel=avaliavel,
        percentual_dentro_prazo=percentual(dentro, avaliavel),
        percentual_com_atraso=percentual(atraso, avaliavel),
    )


def consultar_indicadores(
    db: Session, inicio: date | None, fim: date | None,
) -> IndicadoresResponse:
    return IndicadoresResponse(
        data_inicio=inicio, data_fim=fim,
        setup=_consultar_setup(db, inicio, fim),
        prazos=_consultar_prazos(db, inicio, fim),
    )
