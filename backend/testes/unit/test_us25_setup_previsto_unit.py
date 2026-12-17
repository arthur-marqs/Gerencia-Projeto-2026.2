from uuid import UUID

import pytest

from app.services.sequenciamento_maquinas import calcular_setup_previsto

O1, O2, O3, F1, F2, M1, M2 = (UUID(int=i) for i in range(1, 8))
ORDENS = [O1, O2, O3]
FAMILIAS = {O1: F1, O2: F2, O3: F1}
TEMPOS = {(F1, F2): 20, (F2, F1): 30}


def test_setup_por_maquina_e_direcional():
    assert calcular_setup_previsto(ORDENS, FAMILIAS, dict.fromkeys(ORDENS, M1), TEMPOS) == 50
    assert calcular_setup_previsto(ORDENS, FAMILIAS, {O1: M1, O2: M2, O3: M1}, {}) == 0
    assert calcular_setup_previsto([O2, O1, O3], FAMILIAS, dict.fromkeys(ORDENS, M1), TEMPOS) == 30


@pytest.mark.parametrize(
    "ordens,familias,maquinas,tempos",
    [
        (ORDENS, FAMILIAS, dict.fromkeys(ORDENS, M1), {}),
        (ORDENS, FAMILIAS, dict.fromkeys(ORDENS), TEMPOS),
        (ORDENS, {O1: F1, O2: None, O3: F1}, dict.fromkeys(ORDENS, M1), TEMPOS),
        (ORDENS, FAMILIAS, {O1: M1, O2: M1}, TEMPOS),
        ([O1, O1, O3], FAMILIAS, dict.fromkeys(ORDENS, M1), TEMPOS),
        ([], {}, {}, {}),
    ],
)
def test_dados_insuficientes_nao_sao_zero(ordens, familias, maquinas, tempos):
    assert calcular_setup_previsto(ordens, familias, maquinas, tempos) is None
