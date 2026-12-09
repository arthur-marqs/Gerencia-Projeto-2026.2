from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from uuid import uuid4

from fastapi.testclient import TestClient

import pytest
from sqlalchemy import text

from testes.integration.test_us13_sequencia_sugerida import _login
from testes.integration.test_us18_sequencia_aprovada import publicar


ROTA = "/api/ordens-producao"


def _inserir_ordem_pendente(seeded_auth, codigo):
    from app.models.ordem_producao import OrdemProducao
    from app.models.produto import Produto

    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)

    ordem_id = uuid4()

    with state.engine.begin() as db:
        produto_id = db.execute(
            Produto.__table__.insert()
            .values(
                codigo=f"PROD-{codigo}",
                nome=f"Produto {codigo}",
                unidade="UN",
            )
            .returning(Produto.id_produto)
        ).scalar_one()

        db.execute(
            OrdemProducao.__table__.insert().values(
                id_ordem=ordem_id,
                codigo=codigo,
                produto_id=produto_id,
                quantidade=10,
                criado_por=state.user_id,
            )
        )

    return ordem_id


def test_operador_inicia_ordem_aprovada(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state

    aprovada, ordens = publicar(seeded_auth, quantidade=1, sufixo="US19A")
    ordem_id = ordens[0]["id_ordem"]

    _login(client, state.operator_email, state.password)

    resposta = client.post(f"{ROTA}/{ordem_id}/iniciar")

    assert resposta.status_code == 200, resposta.text

    dados = resposta.json()
    assert dados["status"] == "EM_EXECUCAO"
    assert dados["iniciado_em"] is not None

    consulta = client.get(
        f"/api/planejamentos/aprovacoes/{aprovada['id_aprovacao']}/itens"
    )

    assert consulta.status_code == 200, consulta.text

    item = consulta.json()["itens"][0]
    assert item["status_ordem"] == "EM_EXECUCAO"
    assert item["iniciado_em"] is not None

    with state.engine.connect() as db:
        ordem = db.execute(
            text(
                """
                SELECT status, iniciado_em
                FROM ordens_producao
                WHERE id_ordem = :id
                """
            ),
            {"id": ordem_id},
        ).mappings().one()

    assert ordem["status"] == "EM_EXECUCAO"
    assert ordem["iniciado_em"] is not None


def test_nao_inicia_ordem_sem_aprovacao(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state

    ordem_id = _inserir_ordem_pendente(seeded_auth, "US19-SEM-APROVACAO")

    _login(client, state.operator_email, state.password)

    resposta = client.post(f"{ROTA}/{ordem_id}/iniciar")

    assert resposta.status_code == 409
    assert resposta.json()['detail'] == (
        'A ordem de produção não está disponível para execução.'
    )

    with state.engine.connect() as db:
        ordem = db.execute(
            text(
                """
                SELECT status, iniciado_em
                FROM ordens_producao
                WHERE id_ordem = :id
                """
            ),
            {"id": ordem_id},
        ).mappings().one()

    assert ordem["status"] == "PENDENTE"
    assert ordem["iniciado_em"] is None


@pytest.mark.parametrize("status_inicial", ["EM_EXECUCAO", "CONCLUIDA"])
def test_impede_reinicio_e_preserva_dados_de_execucao(
    seeded_auth, status_inicial
):
    client, state = seeded_auth.client, seeded_auth.state

    _, ordens = publicar(seeded_auth, quantidade=1, sufixo=f"US19{status_inicial}")
    ordem_id = ordens[0]["id_ordem"]

    with state.engine.begin() as db:
        db.execute(
            text(
                """
                UPDATE ordens_producao
                SET status = :status, iniciado_em = NOW()
                WHERE id_ordem = :id
                """
            ),
            {"status": status_inicial, "id": ordem_id},
        )

    with state.engine.connect() as db:
        original = db.execute(
            text(
                """
                SELECT status, iniciado_em
                FROM ordens_producao
                WHERE id_ordem = :id
                """
            ),
            {"id": ordem_id},
        ).mappings().one()

    _login(client, state.operator_email, state.password)

    resposta = client.post(f"{ROTA}/{ordem_id}/iniciar")

    assert resposta.status_code == 409
    assert resposta.json()['detail'] == (
        'A ordem já foi iniciada ou concluída e não pode ser iniciada novamente. Atualize a consulta antes de tentar novamente.'
    )

    with state.engine.connect() as db:
        atual = db.execute(
            text(
                """
                SELECT status, iniciado_em
                FROM ordens_producao
                WHERE id_ordem = :id
                """
            ),
            {"id": ordem_id},
        ).mappings().one()

    assert atual["status"] == original["status"]
    assert atual["iniciado_em"] == original["iniciado_em"]


def test_iniciar_ordem_exige_perfil_operador(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state

    ordem_id = uuid4()

    sem_sessao = client.post(f"{ROTA}/{ordem_id}/iniciar")
    assert sem_sessao.status_code == 401

    _login(client, state.email, state.password)

    como_planejador = client.post(f"{ROTA}/{ordem_id}/iniciar")
    assert como_planejador.status_code == 403

def test_duas_requisicoes_simultaneas_iniciam_ordem_uma_unica_vez(
    seeded_auth,
):
    client, state = seeded_auth.client, seeded_auth.state

    _, ordens = publicar(seeded_auth, quantidade=1, sufixo="US19SIMULTANEA")
    ordem_id = ordens[0]["id_ordem"]

    _login(client, state.operator_email, state.password)
    token = client.cookies.get("setupflow_session")
    assert token

    def iniciar():
        with TestClient(state.app) as concorrente:
            concorrente.cookies.set("setupflow_session", token)
            return concorrente.post(f"{ROTA}/{ordem_id}/iniciar")

    with ThreadPoolExecutor(max_workers=2) as executor:
        respostas = list(executor.map(lambda _: iniciar(), range(2)))

    assert sorted(resposta.status_code for resposta in respostas) == [200, 409]

    sucesso = next(resposta for resposta in respostas if resposta.status_code == 200)
    conflito = next(resposta for resposta in respostas if resposta.status_code == 409)

    dados = sucesso.json()
    assert dados["status"] == "EM_EXECUCAO"
    assert dados["iniciado_em"] is not None
    assert conflito.json()["detail"] == (
        "A ordem j\u00e1 foi iniciada ou conclu\u00edda e n\u00e3o pode ser iniciada novamente. Atualize a consulta antes de tentar novamente."
    )

    instante_original = datetime.fromisoformat(
        dados["iniciado_em"].replace("Z", "+00:00")
    )

    with state.engine.connect() as db:
        ordem = db.execute(
            text(
                """
                SELECT status, iniciado_em
                FROM ordens_producao
                WHERE id_ordem = :id
                """
            ),
            {"id": ordem_id},
        ).mappings().one()

    assert ordem["status"] == "EM_EXECUCAO"
    assert ordem["iniciado_em"] == instante_original
