from datetime import date, datetime
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest

from app.services.sequenciamento import DadosSequenciamento
from app.services.indicadores_planejamento import simular_alternativa, recomendar

O1, O2, O3, F1, F2, M1, M2 = (UUID(int=i) for i in range(1, 8))
ORDENS = [O1, O2, O3]
FAMILIAS = {O1: F1, O2: F2, O3: F1}
TEMPOS = {(F1, F2): 20, (F2, F1): 30}
INICIO = datetime(2026, 12, 8, 22, 0, tzinfo=ZoneInfo("America/Recife"))
DADOS = {O1: DadosSequenciamento(date(2026, 12, 8), "Alta", 60),
         O2: DadosSequenciamento(date(2026, 12, 8), "Média", 60),
         O3: DadosSequenciamento(date(2026, 12, 8), "Baixa", 60)}


def simular(maquinas, sequencia=ORDENS, tempos=TEMPOS, dados=DADOS):
    return simular_alternativa(sequencia, maquinas, FAMILIAS, tempos, dados, INICIO)


def test_maquinas_em_paralelo_e_setup_direcional():
    manual = simular(dict.fromkeys(ORDENS, M1))
    sugerida = simular({O1: M1, O2: M2, O3: M1})
    assert manual["fabricacao_minutos"] == sugerida["fabricacao_minutos"] == 180
    assert manual["setup_minutos"] == 50
    assert manual["conclusao_minutos"] == 230
    assert manual["ordens_atrasadas"] == 2
    assert sugerida["setup_minutos"] == 0
    assert sugerida["conclusao_minutos"] == 120
    assert sugerida["ordens_atrasadas"] == 0  # conclusão exatamente no limite
    assert recomendar(manual, sugerida) == "SUGERIDA"


def test_empate_e_setup_zero_com_cargas_diferentes():
    a = simular({O1: M1, O2: M2, O3: M1})
    b = simular({O1: M1, O2: M2, O3: M1}, [O3, O2, O1])
    assert recomendar(a, b) == "EMPATE"
    # Com menos setup mas conclusão pior, não há recomendação automática.
    assert recomendar({**a, "setup_minutos": 20, "conclusao_minutos": 100}, a) == "DECISAO"
    assert recomendar(a, {**a, "conclusao_minutos": 150}) == "MANUAL"


def test_atraso_de_prioridade_alta_impede_recomendacao_indevida():
    a = simular({O1: M1, O2: M2, O3: M1})
    b = {**a, "setup_minutos": 5, "atrasadas_alta": 0, "atrasadas_baixa": 1}
    c = {**a, "atrasadas_alta": 1}
    assert recomendar(b, c) == "DECISAO"


def test_setup_ausente_nao_e_zero():
    with pytest.raises(KeyError):
        simular(dict.fromkeys(ORDENS, M1), tempos={})


def test_atribuicao_incompleta():
    with pytest.raises(ValueError):
        simular({O1: M1, O2: M2})


def test_dois_setups_zero_mas_conclusao_diferente():
    familia_unica = dict.fromkeys(ORDENS, F1)
    manual = simular_alternativa(ORDENS, dict.fromkeys(ORDENS, M1), familia_unica, {}, DADOS, INICIO)
    sugerida = simular_alternativa(ORDENS, {O1: M1, O2: M2, O3: M1}, familia_unica, {}, DADOS, INICIO)
    assert manual["setup_minutos"] == sugerida["setup_minutos"] == 0
    assert manual["conclusao_minutos"] == 180
    assert sugerida["conclusao_minutos"] == 120
    assert recomendar(manual, sugerida) == "SUGERIDA"
