"""Consulta da matriz e cálculo de setup previsto para sequências manuais."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.item_planejamento import ItemPlanejamento
from app.models.ordem_producao import OrdemProducao
from app.models.produto import Produto
from app.models.tempo_setup_familia import TempoSetupFamilia
from app.services.sequenciamento_maquinas import calcular_setup_previsto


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


def calcular_setup_manual(db: Session, itens: list[ItemPlanejamento]) -> int | None:
    """Usa a sequência manual real, sem inferir uma máquina ou um setup ausente."""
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
