from collections import Counter, defaultdict
from collections.abc import Iterator
from uuid import UUID

from app.services.sequenciamento import pode_iniciar_fila


def distribuir_ordens(
    maquinas_por_ordem: dict[UUID, dict[UUID, str]],
    *,
    carga_inicial: dict[UUID, int] | None = None,
    duracoes: dict[UUID, int] | None = None,
) -> dict[UUID, UUID]:
    """Distribui as ordens entre as máquinas compatíveis."""

    distribuicao: dict[UUID, UUID] = {}
    carga_por_maquina: Counter[UUID] = Counter(carga_inicial or {})
    pesos = duracoes or {}

    for ordem_id, maquinas in maquinas_por_ordem.items():
        if not maquinas:
            raise ValueError(
                f"A ordem {ordem_id} não possui máquina compatível."
            )

        maquina_id = min(
            maquinas,
            key=lambda m: (
                carga_por_maquina[m],
                maquinas[m],
            ),
        )

        distribuicao[ordem_id] = maquina_id
        carga_por_maquina[maquina_id] += pesos.get(ordem_id, 1)

    return distribuicao


def redistribuir_com_setups_cadastrados(
    maquinas_por_ordem: dict[UUID, dict[UUID, str]],
    familias_por_ordem: dict[UUID, UUID],
    tempos: dict[tuple[UUID, UUID], int],
    *,
    familias_iniciais: dict[UUID, UUID] | None = None,
    carga_inicial: dict[UUID, int] | None = None,
    duracoes: dict[UUID, int] | None = None,
) -> dict[UUID, UUID] | None:
    """Procura uma distribuição com os dois sentidos de setup para cada máquina."""
    ordens_equivalentes: dict[tuple[UUID, frozenset[UUID]], list[UUID]] = {}
    for ordem_id, maquinas in maquinas_por_ordem.items():
        chave = (familias_por_ordem[ordem_id], frozenset(maquinas))
        ordens_equivalentes.setdefault(chave, []).append(ordem_id)

    # Ordens da mesma família com as mesmas opções podem compartilhar a máquina.
    grupos = sorted(
        ordens_equivalentes.values(),
        key=lambda ordens: len(maquinas_por_ordem[ordens[0]]),
    )
    familias_por_maquina: dict[UUID, Counter[UUID]] = defaultdict(Counter)
    carga_por_maquina: Counter[UUID] = Counter(carga_inicial or {})
    iniciais = familias_iniciais or {}
    pesos = duracoes or {}

    def maquinas_elegiveis(ordem_id: UUID) -> Iterator[UUID]:
        familia = familias_por_ordem[ordem_id]
        maquinas = maquinas_por_ordem[ordem_id]
        return iter(sorted(
            (
                maquina for maquina in maquinas
                if all(
                    outra == familia
                    or ((familia, outra) in tempos and (outra, familia) in tempos)
                    for outra in familias_por_maquina[maquina]
                )
            ),
            key=lambda maquina: (carga_por_maquina[maquina], maquinas[maquina]),
        ))

    # Se um grupo ficar sem opções, volte à escolha anterior e tente outra máquina.
    tentativas: list[Iterator[UUID]] = []
    maquinas_escolhidas: list[UUID] = []
    while True:
        indice = len(maquinas_escolhidas)
        if indice == len(grupos):
            if all(
                not familias or any(pode_iniciar_fila(iniciais.get(maquina), f, tempos) for f in familias)
                for maquina, familias in familias_por_maquina.items()
            ):
                break
        else:
            grupo = grupos[indice]
            if len(tentativas) == indice:
                tentativas.append(maquinas_elegiveis(grupo[0]))
            maquina = next(tentativas[-1], None)
            if maquina is not None:
                maquinas_escolhidas.append(maquina)
                familias_por_maquina[maquina][familias_por_ordem[grupo[0]]] += 1
                carga_por_maquina[maquina] += sum(pesos.get(ordem, 1) for ordem in grupo)
                continue
            tentativas.pop()

        if not maquinas_escolhidas:
            return None
        anterior = maquinas_escolhidas.pop()
        grupo_anterior = grupos[indice - 1]
        familia_anterior = familias_por_ordem[grupo_anterior[0]]
        familias_por_maquina[anterior][familia_anterior] -= 1
        if familias_por_maquina[anterior][familia_anterior] == 0:
            del familias_por_maquina[anterior][familia_anterior]
        carga_por_maquina[anterior] -= sum(pesos.get(ordem, 1) for ordem in grupo_anterior)

    return {
        ordem_id: maquina
        for grupo, maquina in zip(grupos, maquinas_escolhidas, strict=True)
        for ordem_id in grupo
    }
