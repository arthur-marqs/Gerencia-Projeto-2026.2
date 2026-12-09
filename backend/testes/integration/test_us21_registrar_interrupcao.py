from datetime import datetime

import pytest
from sqlalchemy import text

from testes.integration.test_us13_sequencia_sugerida import _login
from testes.integration.test_us18_sequencia_aprovada import publicar


@pytest.fixture
def ordem_aprovada(seeded_auth):
    _, ordens = publicar(seeded_auth, quantidade=1, sufixo="US21")
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.operator_email, state.password)
    ordem_id = str(ordens[0]["id_ordem"])
    return client, f"/api/ordens-producao/{ordem_id}", ordem_id


def test_registra_data_e_preserva_ordem_em_execucao(ordem_aprovada, seeded_auth):
    client, rota, ordem_id = ordem_aprovada
    inicio = client.post(f"{rota}/iniciar")
    assert inicio.status_code == 200, inicio.text

    # Usa o mesmo relógio que gera registrado_em, sem comparar relógios de processos distintos.
    with seeded_auth.state.engine.connect() as db:
        antes = db.execute(text("SELECT clock_timestamp()")).scalar_one()
        resposta = client.post(f"{rota}/interrupcoes", json={"motivo": "  Falta de material  "})
        depois = db.execute(text("SELECT clock_timestamp()")).scalar_one()

    assert resposta.status_code == 201, resposta.text
    interrupcao = resposta.json()
    assert interrupcao["ordem_id"] == ordem_id
    assert interrupcao["motivo"] == "Falta de material"
    assert antes <= datetime.fromisoformat(interrupcao["registrado_em"]) <= depois
    assert client.get(f"{rota}/interrupcoes").json() == [interrupcao]

    state = seeded_auth.state
    _login(client, state.email, state.password)
    assert client.get(rota).json() == inicio.json()


@pytest.mark.parametrize("concluir", [False, True], ids=["pendente", "concluida"])
def test_bloqueia_registro_em_ordem_fora_de_execucao(ordem_aprovada, concluir):
    client, rota, _ = ordem_aprovada
    if concluir:
        assert client.post(f"{rota}/iniciar").status_code == 200
        assert client.post(f"{rota}/finalizar").status_code == 200

    resposta = client.post(f"{rota}/interrupcoes", json={"motivo": "Falta de material"})

    assert resposta.status_code == 409
    assert resposta.json()["detail"] == "A ordem de produção não está em execução. Atualize a consulta antes de tentar novamente."
    assert client.get(f"{rota}/interrupcoes").json() == []


@pytest.mark.parametrize("dados", [None, {}, {"motivo": ""}, {"motivo": " \t\n"}, {"motivo": None}])
def test_exige_motivo_para_registrar(ordem_aprovada, dados):
    client, rota, _ = ordem_aprovada
    assert client.post(f"{rota}/iniciar").status_code == 200

    resposta = client.post(f"{rota}/interrupcoes", json=dados)

    assert resposta.status_code == 422
    detalhe = resposta.json()["detail"]
    assert "O preenchimento do motivo é obrigatório." in str(detalhe)
    assert client.get(f"{rota}/interrupcoes").json() == []


def test_preserva_interrupcoes_anteriores_apos_novo_registro_e_conclusao(ordem_aprovada):
    client, rota, ordem_id = ordem_aprovada
    assert client.post(f"{rota}/iniciar").status_code == 200

    registros = []
    for motivo in ("Falta de material", "Ajuste da máquina"):
        resposta = client.post(f"{rota}/interrupcoes", json={"motivo": motivo})
        assert resposta.status_code == 201, resposta.text
        registro = resposta.json()
        assert registro["ordem_id"] == ordem_id
        registros.append(registro)

    assert registros[0]["id_interrupcao"] != registros[1]["id_interrupcao"]
    assert client.post(f"{rota}/finalizar").status_code == 200
    assert client.get(f"{rota}/interrupcoes").json() == registros


def test_exige_sessao_de_operador(ordem_aprovada, seeded_auth):
    client, rota, _ = ordem_aprovada
    assert client.post(f"{rota}/iniciar").status_code == 200
    client.cookies.clear()
    caminho = f"{rota}/interrupcoes"
    dados = {"motivo": "Falta de material"}
    assert client.post(caminho, json=dados).status_code == 401
    assert client.get(caminho).status_code == 401

    state = seeded_auth.state
    _login(client, state.email, state.password)
    assert client.post(caminho, json=dados).status_code == 403
    assert client.get(caminho).status_code == 403
    _login(client, state.operator_email, state.password)
    assert client.get(caminho).json() == []
