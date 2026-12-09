"""Simulação de filas independentes, sem calendário ou ocupação externa."""
from datetime import datetime, time, timedelta
from uuid import UUID

from app.services.sequenciamento import DadosSequenciamento, calcular_setups


def simular_alternativa(
    sequencia: list[UUID],
    maquinas: dict[UUID, UUID],
    familias: dict[UUID, UUID],
    tempos: dict[tuple[UUID, UUID], int],
    dados: dict[UUID, DadosSequenciamento],
    inicio: datetime,
) -> dict:
    if not sequencia or len(sequencia) != len(set(sequencia)) or set(sequencia) != set(maquinas) or set(sequencia) != set(dados):
        raise ValueError("A simulação exige dados completos e ordens únicas.")
    filas: dict[UUID, list[UUID]] = {}
    for ordem in sequencia:
        filas.setdefault(maquinas[ordem], []).append(ordem)
    cargas = []
    atrasos = {"Alta": 0, "Média": 0, "Baixa": 0}
    for maquina, fila in filas.items():
        setups = calcular_setups(fila, familias, tempos)
        fabricacao = decorrido = 0
        atrasadas = 0
        for ordem, setup in zip(fila, setups, strict=True):
            info = dados[ordem]
            if info.duracao_estimada_minutos <= 0 or setup < 0:
                raise ValueError("Duração ou setup inválido.")
            fabricacao += info.duracao_estimada_minutos
            decorrido += setup + info.duracao_estimada_minutos
            limite = datetime.combine(info.prazo, time.min, tzinfo=inicio.tzinfo) + timedelta(days=1)
            if decorrido * 60 > (limite - inicio).total_seconds():
                atrasadas += 1
                atrasos[info.prioridade] += 1
        cargas.append({"maquina_id": maquina, "fabricacao_minutos": fabricacao,
                       "setup_minutos": sum(setups), "carga_minutos": decorrido,
                       "ordens_atrasadas": atrasadas})
    return {"fabricacao_minutos": sum(c["fabricacao_minutos"] for c in cargas),
            "setup_minutos": sum(c["setup_minutos"] for c in cargas),
            "conclusao_minutos": max(c["carga_minutos"] for c in cargas),
            "ordens_atrasadas": sum(atrasos.values()),
            "atrasadas_alta": atrasos["Alta"], "atrasadas_media": atrasos["Média"],
            "atrasadas_baixa": atrasos["Baixa"], "maquinas": cargas}


def recomendar(manual: dict, sugerida: dict) -> str:
    """Recomenda apenas dominância: nenhuma piora nos critérios considerados."""
    chaves = ("setup_minutos", "conclusao_minutos", "atrasadas_alta", "atrasadas_media", "atrasadas_baixa")
    a, b = [manual[c] for c in chaves], [sugerida[c] for c in chaves]
    if a == b:
        return "EMPATE"
    if all(x <= y for x, y in zip(a, b, strict=True)):
        return "MANUAL"
    if all(y <= x for x, y in zip(a, b, strict=True)):
        return "SUGERIDA"
    return "DECISAO"
