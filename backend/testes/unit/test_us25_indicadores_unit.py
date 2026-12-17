import pytest

from app.services.indicadores_producao import percentual


@pytest.mark.parametrize("numerador,denominador,esperado", [
    (30, 50, 60.0),
    (-20, 100, -20.0),
    (2, 3, 66.67),
    (0, 10, 0.0),
    (0, 0, None),
    (-10, 0, None),
])
def test_percentual(numerador, denominador, esperado):
    assert percentual(numerador, denominador) == esperado
