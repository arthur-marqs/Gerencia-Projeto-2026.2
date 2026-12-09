"""Validação dos minutos efetivos e da versão (US22), sem banco de dados."""
from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.schemas.ordem_producao import TempoRealExecucaoUpdate


@pytest.mark.parametrize("valor", [1, 105.5, "105.500", "0.001", "99999999999.999"])
def test_aceita_tempo_positivo(valor):
    dados = TempoRealExecucaoUpdate(tempo_real_execucao_minutos=valor, versao_tempo_real=0)
    assert dados.tempo_real_execucao_minutos == Decimal(str(valor))


@pytest.mark.parametrize("valor", [None, "", "  ", "abc", 0, -1, True, [], {}, "NaN", "Infinity", "0.0001", "100000000000"])
def test_rejeita_tempo_invalido(valor):
    with pytest.raises(ValidationError):
        TempoRealExecucaoUpdate(tempo_real_execucao_minutos=valor, versao_tempo_real=0)


@pytest.mark.parametrize("versao", [-1, True, "0", 0.5, None, 9223372036854775807])
def test_rejeita_versao_invalida(versao):
    with pytest.raises(ValidationError):
        TempoRealExecucaoUpdate(tempo_real_execucao_minutos=100, versao_tempo_real=versao)


def test_exige_os_dois_campos():
    for dados in ({}, {"versao_tempo_real": 0}, {"tempo_real_execucao_minutos": 1}):
        with pytest.raises(ValidationError):
            TempoRealExecucaoUpdate.model_validate(dados)
