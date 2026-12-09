from sqlalchemy import text

from testes.integration.test_us13_sequencia_sugerida import SUGESTOES, _maquina_cenario, _post, _setup, cenario_ab

PLANOS = "/api/planejamentos"


def _plano(client, ordens):
    m = _maquina_cenario(client)
    return _post(client, PLANOS, {"nome": "Rascunho", "ordens_ids": ordens, "maquinas_por_ordem": dict.fromkeys(ordens, m)})


def test_vinculo_explicito_e_regeneracao(cenario_ab):
    client, _, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    plano = _plano(client, ordens)
    idp = plano["id_planejamento"]
    rota = f"{PLANOS}/{idp}"
    avulsa = _post(client, SUGESTOES, {"ordens_ids": ordens})
    assert client.get(f"{rota}/sugestao").status_code == 404
    assert client.post(f"{PLANOS}/aprovacoes", json={"origem": "sugerida", "origem_id": avulsa["id_sugestao"]}).status_code == 409
    dados = {"ordens_ids": ordens, "planejamento_id": idp}
    s1 = _post(client, SUGESTOES, dados)
    assert s1["geracao"] == 1 and s1["planejamento_id"] == idp
    assert client.get(f"{rota}/sugestao").json()["id_sugestao"] == s1["id_sugestao"]
    assert client.get(f"{PLANOS}/situacoes").json()[idp] == "SUGESTAO_GERADA"
    s2 = _post(client, SUGESTOES, dados)
    assert s2["geracao"] == 2
    assert client.get(f"{rota}/sugestao").json()["id_sugestao"] == s2["id_sugestao"]
    assert client.post(f"{PLANOS}/aprovacoes", json={"origem": "sugerida", "origem_id": s1["id_sugestao"]}).status_code == 409
    assert client.get(f"{SUGESTOES}/{avulsa['id_sugestao']}").status_code == 200


def test_edicao_desatualiza_e_exclusao_libera(cenario_ab):
    client, _, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    plano = _plano(client, ordens)
    idp = plano["id_planejamento"]
    rota = f"{PLANOS}/{idp}"
    s = _post(client, SUGESTOES, {"ordens_ids": ordens, "planejamento_id": idp})
    assert client.put(rota, json={"nome": "Editado", "ordens_ids": list(reversed(ordens)), "maquinas_por_ordem": dict.fromkeys(ordens, _maquina_cenario(client))}).status_code == 200
    assert client.get(f"{PLANOS}/situacoes").json()[idp] == "DESATUALIZADO"
    assert client.get(f"{rota}/comparacao").status_code == 409
    assert client.post(f"{PLANOS}/aprovacoes", json={"origem": "sugerida", "origem_id": s["id_sugestao"]}).status_code == 409
    assert client.delete(rota).status_code == 204
    assert client.get(f"{SUGESTOES}/{s['id_sugestao']}").status_code == 404
    assert _plano(client, ordens)["id_planejamento"] != idp


def test_protege_aprovacao_vinculada(cenario_ab):
    client, _, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    plano = _plano(client, ordens)
    idp = plano["id_planejamento"]
    sugestao = _post(client, SUGESTOES, {"ordens_ids": ordens, "planejamento_id": idp})
    _post(client, f"{PLANOS}/aprovacoes", {"origem": "sugerida", "origem_id": sugestao["id_sugestao"]})
    assert client.get(f"{PLANOS}/situacoes").json()[idp] == "APROVADO"
    assert client.delete(f"{PLANOS}/{idp}").status_code == 409


def test_alteracao_setup_desatualiza_sugestao(cenario_ab):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    plano = _plano(client, ordens)
    idp = plano["id_planejamento"]
    _post(client, SUGESTOES, {"ordens_ids": ordens, "planejamento_id": idp})
    with state.engine.begin() as conn:
        conn.execute(text("UPDATE tempos_setup_familias SET tempo_setup_minutos = 25 WHERE familia_origem_id = :a AND familia_destino_id = :b"), {"a": a, "b": b})
    assert client.get(f"{PLANOS}/situacoes").json()[idp] == "DESATUALIZADO"
    assert client.get(f"{PLANOS}/{idp}/sugestao").status_code == 409
    _post(client, SUGESTOES, {"ordens_ids": ordens, "planejamento_id": idp})
    assert client.get(f"{PLANOS}/situacoes").json()[idp] == "SUGESTAO_GERADA"
