"""Consulta da matriz e cálculo de setup previsto para sequências manuais."""

from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.item_planejamento import ItemPlanejamento
from app.models.ordem_producao import OrdemProducao
from app.models.planejamento import Planejamento
from app.models.produto import Produto
from app.models.sugestao_planejamento import ItemSugestaoPlanejamento, SugestaoPlanejamento
from app.models.tempo_setup_familia import TempoSetupFamilia
from app.services.maquinas_planejamento import ordens_com_maquina_invalida
from app.services.sequenciamento_maquinas import calcular_setup_previsto
from app.services.vinculos_planejamento import assinatura_plano


def carregar_tempos_setup(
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


def _calcular_setup_dos_itens(
    db: Session, itens: Sequence[ItemPlanejamento | ItemSugestaoPlanejamento],
) -> int | None:
    """Usa as máquinas efetivamente atribuídas, sem inferir dados ausentes."""
    ordenados = sorted(itens, key=lambda item: item.posicao)
    sequencia = [item.ordem_id for item in ordenados]
    maquinas = {item.ordem_id: item.maquina_id for item in ordenados}
    if not sequencia or any(maquina is None for maquina in maquinas.values()):
        return None

    familias = dict(db.execute(
        select(OrdemProducao.id_ordem, Produto.family_id)
        .join(OrdemProducao.produto)
        .where(OrdemProducao.id_ordem.in_(sequencia))
    ).all())
    tempos = carregar_tempos_setup(db, list({
        familia for familia in familias.values() if familia is not None
    }))
    return calcular_setup_previsto(sequencia, familias, maquinas, tempos)


def calcular_setup_manual(db: Session, itens: list[ItemPlanejamento]) -> int | None:
    return _calcular_setup_dos_itens(db, itens)


def recuperar_setup_manual_legado(db: Session, sugestao: SugestaoPlanejamento) -> int | None:
    """Recupera uma previsão ausente somente com dados históricos verificáveis.

    A consulta é somente leitura. Não substitui snapshots registrados e não usa
    o setup original da distribuição sugerida como se fosse o plano manual.
    """
    plano_id = sugestao.planejamento_id
    assinatura = sugestao.assinatura
    if plano_id is None or not assinatura or assinatura != assinatura_plano(db, plano_id):
        return None

    plano = db.get(Planejamento, plano_id, options=[selectinload(Planejamento.itens)])
    if plano is None or not plano.itens or not sugestao.itens:
        return None

    manual = sorted(plano.itens, key=lambda item: item.posicao)
    original = sorted(sugestao.itens, key=lambda item: item.posicao_original)
    if [item.ordem_id for item in manual] != [item.ordem_id for item in original]:
        return None

    for itens in (manual, sugestao.itens):
        atribuicoes = {item.ordem_id: item.maquina_id for item in itens if item.maquina_id is not None}
        if len(atribuicoes) != len(itens) or ordens_com_maquina_invalida(db, atribuicoes):
            return None

    manual_minutos = _calcular_setup_dos_itens(db, manual)
    sugerido_minutos = _calcular_setup_dos_itens(db, sugestao.itens)
    if manual_minutos is None or sugerido_minutos != sugestao.tempo_setup_total_minutos:
        return None

    # Confere novamente após ler a matriz/atribuições, para não combinar
    # valores de uma alteração concorrente com a assinatura anterior.
    if assinatura != assinatura_plano(db, plano_id):
        return None
    return manual_minutos
