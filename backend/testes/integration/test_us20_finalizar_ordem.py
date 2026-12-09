
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from datetime import datetime
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import event as sqlalchemy_event, text

from testes.integration.test_us13_sequencia_sugerida import _login
from testes.integration.test_us18_sequencia_aprovada import publicar


ROTA = "/api/ordens-producao"


def _consultar_ordem(state, ordem_id):
    with state.engine.connect() as db:
        ordem = db.execute(
            text(
                """
                SELECT status, iniciado_em, concluido_em
                FROM ordens_producao
                WHERE id_ordem = :id
                """
            ),
            {"id": ordem_id},
        ).mappings().one()

    return dict(ordem)


def _interpretar_data(valor):
    return datetime.fromisoformat(valor.replace("Z", "+00:00"))


def test_operador_finaliza_ordem_em_execucao(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state

    aprovada, ordens = publicar(
        seeded_auth, quantidade=1, sufixo="US20FINALIZAR"
    )
    ordem_id = ordens[0]["id_ordem"]

    _login(client, state.operator_email, state.password)

    inicio = client.post(f"{ROTA}/{ordem_id}/iniciar")
    assert inicio.status_code == 200, inicio.text

    dados_inicio = inicio.json()

    resposta = client.post(f"{ROTA}/{ordem_id}/finalizar")
    assert resposta.status_code == 200, resposta.text

    dados = resposta.json()
    assert dados["status"] == "CONCLUIDA"
    assert dados["iniciado_em"] == dados_inicio["iniciado_em"]
    assert dados["concluido_em"] is not None

    consulta = client.get(
        f"/api/planejamentos/aprovacoes/{aprovada['id_aprovacao']}/itens"
    )
    assert consulta.status_code == 200, consulta.text

    item = consulta.json()["itens"][0]
    assert item["status_ordem"] == "CONCLUIDA"
    assert item["iniciado_em"] == dados_inicio["iniciado_em"]
    assert item["concluido_em"] == dados["concluido_em"]

    ordem = _consultar_ordem(state, ordem_id)
    assert ordem["status"] == "CONCLUIDA"
    assert ordem["iniciado_em"] == _interpretar_data(dados_inicio["iniciado_em"])
    assert ordem["concluido_em"] == _interpretar_data(dados["concluido_em"])


@pytest.mark.parametrize("status_inicial", ["PENDENTE", "CONCLUIDA"])
def test_nao_finaliza_ordem_fora_de_execucao_e_preserva_dados(
    seeded_auth, status_inicial
):
    client, state = seeded_auth.client, seeded_auth.state

    _, ordens = publicar(
        seeded_auth, quantidade=1, sufixo=f"US20INVALIDA{status_inicial}"
    )
    ordem_id = ordens[0]["id_ordem"]

    if status_inicial == "CONCLUIDA":
        with state.engine.begin() as db:
            db.execute(
                text(
                    """
                    UPDATE ordens_producao
                    SET status = 'CONCLUIDA',
                        iniciado_em = NOW() - INTERVAL '1 hour',
                        concluido_em = NOW() - INTERVAL '10 minutes'
                    WHERE id_ordem = :id
                    """
                ),
                {"id": ordem_id},
            )

    original = _consultar_ordem(state, ordem_id)

    _login(client, state.operator_email, state.password)

    resposta = client.post(f"{ROTA}/{ordem_id}/finalizar")

    assert resposta.status_code == 409
    assert resposta.json()["detail"] == (
        "A ordem nao esta em execucao e nao pode ser finalizada. Atualize a consulta antes de tentar novamente."
    )

    atual = _consultar_ordem(state, ordem_id)
    assert atual["status"] == original["status"]
    assert atual["iniciado_em"] == original["iniciado_em"]
    assert atual["concluido_em"] == original["concluido_em"]


def test_finalizar_ordem_inexistente_retorna_404(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state

    _login(client, state.operator_email, state.password)

    resposta = client.post(f"{ROTA}/{uuid4()}/finalizar")

    assert resposta.status_code == 404
    assert resposta.json()["detail"] == "Ordem de producao nao encontrada."


def test_finalizar_ordem_exige_perfil_operador(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state

    sem_sessao = client.post(f"{ROTA}/{uuid4()}/finalizar")
    assert sem_sessao.status_code == 401

    _login(client, state.email, state.password)

    como_planejador = client.post(f"{ROTA}/{uuid4()}/finalizar")
    assert como_planejador.status_code == 403


def test_duas_requisicoes_simultaneas_finalizam_ordem_uma_unica_vez(
    seeded_auth,
):
    client, state = seeded_auth.client, seeded_auth.state

    _, ordens = publicar(
        seeded_auth, quantidade=1, sufixo="US20SIMULTANEA"
    )
    ordem_id = ordens[0]["id_ordem"]

    _login(client, state.operator_email, state.password)

    inicio = client.post(f"{ROTA}/{ordem_id}/iniciar")
    assert inicio.status_code == 200, inicio.text

    dados_inicio = inicio.json()
    token = client.cookies.get("setupflow_session")
    assert token

    def finalizar():
        with TestClient(state.app) as concorrente:
            concorrente.cookies.set("setupflow_session", token)
            return concorrente.post(f"{ROTA}/{ordem_id}/finalizar")

    with ThreadPoolExecutor(max_workers=2) as executor:
        respostas = list(executor.map(lambda _: finalizar(), range(2)))

    assert sorted(resposta.status_code for resposta in respostas) == [200, 409]

    sucesso = next(
        resposta for resposta in respostas if resposta.status_code == 200
    )
    conflito = next(
        resposta for resposta in respostas if resposta.status_code == 409
    )

    dados = sucesso.json()
    assert dados["status"] == "CONCLUIDA"
    assert dados["iniciado_em"] == dados_inicio["iniciado_em"]
    assert dados["concluido_em"] is not None

    assert conflito.json()["detail"] == (
        "A ordem nao esta em execucao e nao pode ser finalizada. Atualize a consulta antes de tentar novamente."
    )

    ordem = _consultar_ordem(state, ordem_id)
    assert ordem["status"] == "CONCLUIDA"
    assert ordem["iniciado_em"] == _interpretar_data(dados_inicio["iniciado_em"])
    assert ordem["concluido_em"] == _interpretar_data(dados["concluido_em"])

def test_finalizacao_aguarda_inicio_concorrente_sem_inverter_timestamps(
    seeded_auth,
):
    client, state = seeded_auth.client, seeded_auth.state

    _, ordens = publicar(
        seeded_auth, quantidade=1, sufixo="US20CORRIDA"
    )
    ordem_id = ordens[0]["id_ordem"]

    _login(client, state.operator_email, state.password)

    token = client.cookies.get("setupflow_session")
    assert token

    bloqueio_finalizacao_pendente = Event()
    liberar_finalizacao = Event()

    def pausar_antes_da_finalizacao(
        conexao, cursor, statement, parameters, context, executemany
    ):
        sql = " ".join(statement.lower().split())

        if (
            sql.startswith("select ")
            and "from ordens_producao" in sql
            and "for update" in sql
        ):
            bloqueio_finalizacao_pendente.set()

            if not liberar_finalizacao.wait(timeout=15):
                raise TimeoutError(
                    "A finalizacao nao foi liberada pelo teste."
                )

    def finalizar():
        with TestClient(state.app) as concorrente:
            concorrente.cookies.set("setupflow_session", token)
            return concorrente.post(f"{ROTA}/{ordem_id}/finalizar")

    sqlalchemy_event.listen(
        state.engine,
        "before_cursor_execute",
        pausar_antes_da_finalizacao,
    )

    try:
        with ThreadPoolExecutor(max_workers=1) as executor:
            futura_finalizacao = executor.submit(finalizar)

            try:
                assert bloqueio_finalizacao_pendente.wait(timeout=10), (
                    "A requisicao de finalizacao nao chegou ao bloqueio."
                )

                inicio = client.post(f"{ROTA}/{ordem_id}/iniciar")
                assert inicio.status_code == 200, inicio.text
            finally:
                liberar_finalizacao.set()

            finalizacao = futura_finalizacao.result(timeout=15)
    finally:
        liberar_finalizacao.set()
        sqlalchemy_event.remove(
            state.engine,
            "before_cursor_execute",
            pausar_antes_da_finalizacao,
        )

    assert finalizacao.status_code == 200, finalizacao.text

    dados_inicio = inicio.json()
    dados_finalizacao = finalizacao.json()

    assert dados_finalizacao["status"] == "CONCLUIDA"
    assert _interpretar_data(dados_finalizacao["concluido_em"]) >= (
        _interpretar_data(dados_inicio["iniciado_em"])
    )

    ordem = _consultar_ordem(state, ordem_id)
    assert ordem["status"] == "CONCLUIDA"
    assert ordem["concluido_em"] >= ordem["iniciado_em"]
