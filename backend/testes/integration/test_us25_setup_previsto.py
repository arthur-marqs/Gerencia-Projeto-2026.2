"""US25: preservação das previsões de setup na geração e na aprovação."""

import pytest
from sqlalchemy import text

from testes.integration.test_us13_sequencia_sugerida import (
    SUGESTOES, _maquina_cenario, _post, _setup, cenario_ab,
)
from testes.integration.test_melhorias_gestao_planejamento import _plano

PLANOS = "/api/planejamentos"
APROVACOES = f"{PLANOS}/aprovacoes"


@pytest.mark.parametrize("origem,esperado", [("manual", 50), ("sugerida", 0)])
def test_preserva_manual_real_e_setup_aprovado(cenario_ab, origem, esperado):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    m1 = _maquina_cenario(client)
    m2 = _post(client, "/api/maquinas", {"codigo": "M02", "nome": "Máquina M02"})["id_maquina"]
    produto = client.get(f"/api/ordens-producao/{ordens[1]}").json()["produto_id"]
    assert client.put(f"/api/produtos/{produto}/maquinas", json={"maquinas_ids": [m1, m2]}).status_code == 200
    plano = _plano(client, ordens)
    idp = plano["id_planejamento"]
    sugestao = _post(client, SUGESTOES, {"ordens_ids": ordens, "planejamento_id": idp})
    ids = sugestao["id_sugestao"]
    assert sugestao["tempo_setup_original_minutos"] == 0
    assert sugestao["tempo_setup_total_minutos"] == 0
    setup = client.get(f"{PLANOS}/{idp}/comparacao").json()["setup"]
    assert setup["manual_minutos"] == 50

    fonte = plano if origem == "manual" else sugestao
    pedido = {
        "origem": origem, "origem_id": idp if origem == "manual" else ids,
        "ordens_ids": [i["ordem_id"] for i in fonte["itens"]],
        "comparacao_sugestao_id": ids,
    }
    aprovada = _post(client, APROVACOES, pedido)
    ida = aprovada["id_aprovacao"]

    def conferir():
        with state.engine.connect() as db:
            assert db.scalar(text("SELECT tempo_setup_manual_minutos FROM sugestoes_planejamento WHERE id_sugestao = :id"), {"id": ids}) == 50
            assert db.scalar(text("SELECT tempo_setup_previsto_minutos FROM aprovacoes_planejamento WHERE id_aprovacao = :id"), {"id": ida}) == esperado

    conferir()
    with state.engine.begin() as db:
        db.execute(text("UPDATE tempos_setup_familias SET tempo_setup_minutos = 99"))
    assert client.post(APROVACOES, json=pedido).status_code == 200
    conferir()


@pytest.mark.parametrize("cadastrar_tempos,esperado", [(True, 50), (False, None)])
def test_aprovacao_manual_sem_sugestao(cenario_ab, cadastrar_tempos, esperado):
    client, state, a, b, ordens = cenario_ab
    if cadastrar_tempos:
        _setup(client, a, b, 20)
        _setup(client, b, a, 30)
    plano = _plano(client, ordens)
    aprovada = _post(client, APROVACOES, {"origem": "manual", "origem_id": plano["id_planejamento"]})
    with state.engine.connect() as db:
        assert db.scalar(text("SELECT tempo_setup_previsto_minutos FROM aprovacoes_planejamento WHERE id_aprovacao = :id"), {"id": aprovada["id_aprovacao"]}) == esperado


def test_sugestao_avulsa_nao_inventa_planejamento_manual(cenario_ab):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    sugestao = _post(client, SUGESTOES, {"ordens_ids": ordens})
    with state.engine.connect() as db:
        assert db.scalar(text("SELECT tempo_setup_manual_minutos FROM sugestoes_planejamento WHERE id_sugestao = :id"), {"id": sugestao["id_sugestao"]}) is None
