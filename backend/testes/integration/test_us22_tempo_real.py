"""US22: persistência, permissões, estados e proteção contra gravação desatualizada."""
from decimal import Decimal
from importlib import import_module
from uuid import UUID, uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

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
    resposta = client.patch(f"{rota}/tempo-real", json=dados())
    assert resposta.status_code == 409
    assert resposta.json()["detail"] == "A ordem ainda não foi iniciada. Inicie a execução para registrar o tempo real."
    assert client.patch(f"/api/ordens-producao/{uuid4()}/tempo-real", json=dados()).status_code == 404
    atual = item(client, consulta)
    assert atual["status_ordem"] == "PENDENTE"
    assert atual["iniciado_em"] is None
    assert atual["tempo_real_execucao_minutos"] is None
    assert atual["versao_tempo_real"] == 0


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


def test_normaliza_estado_legado_e_permite_registro(execucao):
    client, state, rota, consulta = execucao
    id_ordem = UUID(rota.rsplit("/", 1)[1])
    inicio = client.post(f"{rota}/iniciar")
    assert inicio.status_code == 200, inicio.text
    assert client.post(f"{rota}/interrupcoes", json={"motivo": "Ajuste legado"}).status_code == 201
    historico = client.get(f"{rota}/interrupcoes").json()
    migration = import_module("migrations.versions.34f8a2c6e901_normaliza_estado_legado_us22")
    # Exercita a migration real em uma transação do banco isolado de testes,
    # sem alterar o histórico alembic_version nem rebaixar o esquema inteiro.
    with state.engine.begin() as conexao:
        with Operations.context(MigrationContext.configure(conexao)):
            migration.downgrade()
            conexao.execute(text("UPDATE ordens_producao SET status = 'EM_PRODUCAO' WHERE id_ordem = :id"), {"id": id_ordem})
            migration.upgrade()
        with pytest.raises(IntegrityError):
            with conexao.begin_nested():
                conexao.execute(text("UPDATE ordens_producao SET status = 'EM_PRODUCAO' WHERE id_ordem = :id"), {"id": id_ordem})
    normalizada = item(client, consulta)
    assert normalizada["status_ordem"] == "EM_EXECUCAO"
    assert normalizada["iniciado_em"] == inicio.json()["iniciado_em"]
    assert normalizada["concluido_em"] is None
    assert normalizada["tempo_real_execucao_minutos"] is None
    assert normalizada["versao_tempo_real"] == 0
    resposta = client.patch(f"{rota}/tempo-real", json=dados(105.5))
    assert resposta.status_code == 200, resposta.text
    assert Decimal(resposta.json()["tempo_real_execucao_minutos"]) == Decimal("105.5")
    assert resposta.json()["status"] == "EM_EXECUCAO"
    assert client.get(f"{rota}/interrupcoes").json() == historico
