import pytest

from testes.integration.test_us13_sequencia_sugerida import SUGESTOES, _login, _post, _setup, cenario_ab
from testes.integration.test_melhorias_gestao_planejamento import _plano

PLANOS = "/api/planejamentos"
APROVACOES = f"{PLANOS}/aprovacoes"


@pytest.mark.parametrize("origem", ["manual", "sugerida"])
def test_aprovacao_a_partir_da_comparacao(cenario_ab, origem):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    plano = _plano(client, ordens)
    idp = plano["id_planejamento"]
    sugestao = _post(client, SUGESTOES, {"ordens_ids": ordens, "planejamento_id": idp})
    fonte = plano if origem == "manual" else sugestao
    pedido = {"origem": origem, "origem_id": idp if origem == "manual" else sugestao["id_sugestao"],
              "ordens_ids": [i["ordem_id"] for i in fonte["itens"]], "comparacao_sugestao_id": sugestao["id_sugestao"]}
    aprovado = _post(client, APROVACOES, pedido)
    assert aprovado["origem"] == origem
    assert [i["maquina_id"] for i in aprovado["itens"]] == [i["maquina_id"] for i in fonte["itens"]]
    assert client.get(f"{APROVACOES}/por-planejamento/{idp}").json() == aprovado
    assert client.get(f"{PLANOS}/situacoes").json()[idp] == "APROVADO"
    assert client.delete(f"{PLANOS}/{idp}").status_code == 409
    assert client.post(APROVACOES, json=pedido).status_code == 200
    _login(client, state.operator_email, state.password)
    assert client.get(f"{APROVACOES}/por-planejamento/{idp}").json() == aprovado
    assert client.post(APROVACOES, json=pedido).status_code == 403


@pytest.mark.parametrize("origem", ["manual", "sugerida"])
def test_comparacao_antiga_nao_pode_ser_aprovada(cenario_ab, origem):
    client, _, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    plano = _plano(client, ordens)
    idp = plano["id_planejamento"]
    dados = {"ordens_ids": ordens, "planejamento_id": idp}
    s1 = _post(client, SUGESTOES, dados)
    _post(client, SUGESTOES, dados)
    fonte = plano if origem == "manual" else s1
    resposta = client.post(APROVACOES, json={"origem": origem, "origem_id": idp if origem == "manual" else s1["id_sugestao"],
        "ordens_ids": [i["ordem_id"] for i in fonte["itens"]], "comparacao_sugestao_id": s1["id_sugestao"]})
    assert resposta.status_code == 409, resposta.text
    assert client.get(APROVACOES).json() == []
    assert client.get(f"{APROVACOES}/por-planejamento/{idp}").status_code == 404
