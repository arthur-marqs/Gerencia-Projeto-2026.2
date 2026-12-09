"""US22: persistência, permissões, estados e proteção contra gravação desatualizada."""
from decimal import Decimal
from uuid import uuid4

import pytest

from testes.integration.test_us13_sequencia_sugerida import _login
from testes.integration.test_us18_sequencia_aprovada import APROVACOES, publicar, perfil_consulta


@pytest.fixture
def execucao(seeded_auth):
    aprovada, ordens = publicar(seeded_auth, 1, "US22")
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.operator_email, state.password)
    rota = f"/api/ordens-producao/{ordens[0]['id_ordem']}"
    consulta = f"{APROVACOES}/{aprovada['id_aprovacao']}/itens"
    return client, state, rota, consulta


def dados(tempo=105.5, versao=0):
    return {"tempo_real_execucao_minutos": tempo, "versao_tempo_real": versao}


def item(client, consulta):
    resposta = client.get(consulta)
    assert resposta.status_code == 200, resposta.text
    return resposta.json()["itens"][0]


def test_registra_em_execucao_e_concluida_preservando_interrupcoes(execucao):
    client, state, rota, consulta = execucao
    inicial = item(client, consulta)
    assert inicial["tempo_real_execucao_minutos"] is None and inicial["versao_tempo_real"] == 0
    assert client.post(f"{rota}/iniciar").status_code == 200
    assert client.post(f"{rota}/interrupcoes", json={"motivo": "Ajuste de molde"}).status_code == 201
    historico = client.get(f"{rota}/interrupcoes").json()
    resposta = client.patch(f"{rota}/tempo-real", json=dados())
    assert resposta.status_code == 200, resposta.text
    registrado = resposta.json()
    assert Decimal(registrado["tempo_real_execucao_minutos"]) == Decimal("105.5")
    assert registrado["versao_tempo_real"] == 1
    assert registrado["status"] == "EM_EXECUCAO"
    assert client.post(f"{rota}/finalizar").status_code == 200
    assert Decimal(item(client, consulta)["tempo_real_execucao_minutos"]) == Decimal("105.5")
    resposta = client.patch(f"{rota}/tempo-real", json=dados(115, 1))
    assert resposta.status_code == 200, resposta.text
    final = resposta.json()
    assert final["status"] == "CONCLUIDA" and final["versao_tempo_real"] == 2
    assert final["iniciado_em"] == registrado["iniciado_em"] and final["concluido_em"]
    assert client.get(f"{rota}/interrupcoes").json() == historico
    _login(client, state.email, state.password)
    assert Decimal(item(client, consulta)["tempo_real_execucao_minutos"]) == Decimal(115)
    assert client.get(rota).json() == final


def test_bloqueia_pendente_e_ordem_inexistente(execucao):
    client, _, rota, consulta = execucao
    assert client.patch(f"{rota}/tempo-real", json=dados()).status_code == 409
    assert client.patch(f"/api/ordens-producao/{uuid4()}/tempo-real", json=dados()).status_code == 404
    assert item(client, consulta)["tempo_real_execucao_minutos"] is None


@pytest.mark.parametrize("payload", [None, {}, dados(None), dados(""), dados("abc"), dados(0), dados(-1), dados(True), dados("0.0001")])
def test_rejeita_dados_invalidos_sem_gravar(execucao, payload):
    client, _, rota, consulta = execucao
    assert client.post(f"{rota}/iniciar").status_code == 200
    assert client.patch(f"{rota}/tempo-real", json=payload).status_code == 422
    atual = item(client, consulta)
    assert atual["tempo_real_execucao_minutos"] is None and atual["versao_tempo_real"] == 0


def test_rejeita_versao_desatualizada(execucao):
    client, _, rota, consulta = execucao
    assert client.post(f"{rota}/iniciar").status_code == 200
    assert client.patch(f"{rota}/tempo-real", json=dados(90, 0)).status_code == 200
    assert client.patch(f"{rota}/tempo-real", json=dados(100, 0)).status_code == 409
    atual = item(client, consulta)
    assert Decimal(atual["tempo_real_execucao_minutos"]) == Decimal(90)
    assert atual["versao_tempo_real"] == 1


def test_permissoes(execucao):
    client, state, rota, _ = execucao
    assert client.post(f"{rota}/iniciar").status_code == 200
    client.cookies.clear()
    assert client.patch(f"{rota}/tempo-real", json=dados()).status_code == 401
    _login(client, state.email, state.password)
    assert client.patch(f"{rota}/tempo-real", json=dados()).status_code == 403
    perfil_consulta(state, "ADMINISTRADOR")
    _login(client, state.operator_email, state.password)
    assert client.patch(f"{rota}/tempo-real", json=dados()).status_code == 403
    perfil_consulta(state, "OPERADOR")
    _login(client, state.operator_email, state.password)
    assert client.patch(f"{rota}/tempo-real", json=dados()).status_code == 200
