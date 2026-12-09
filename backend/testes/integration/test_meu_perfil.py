"""Troca de senha da própria conta, sem alteração dos perfis."""
from fastapi.testclient import TestClient
from sqlalchemy import text

API = "/api/auth/me/senha"
NOVA = "NovaSenhaTeste!2026"


def login(client, email, senha):
    return client.post("/api/auth/login", json={"email": email, "password": senha})


def dados(atual, **mudancas):
    return {"senha_atual": atual, "nova_senha": NOVA, "confirmacao": NOVA, **mudancas}


def test_sem_sessao(client, auth_state):
    assert client.post(API, json=dados(auth_state.password)).status_code == 401


def test_senha_incorreta_preserva_sessao(client, auth_state):
    assert login(client, auth_state.email, auth_state.password).status_code == 200
    r = client.post(API, json=dados("Senha incorreta"))
    assert r.status_code == 400
    assert client.get("/api/auth/me").status_code == 200
    assert login(client, auth_state.email, auth_state.password).status_code == 200


def test_validacao_sem_expor_senhas_ou_permitir_perfis(client, auth_state):
    assert login(client, auth_state.email, auth_state.password).status_code == 200
    for payload in (dados(auth_state.password, confirmacao="OutraSenha123"),
                    dados(auth_state.password, nova_senha="curta", confirmacao="curta"),
                    dados(auth_state.password, nova_senha=auth_state.password, confirmacao=auth_state.password),
                    dados(auth_state.password, perfis=["ADMINISTRADOR"])):
        r = client.post(API, json=payload)
        assert r.status_code == 422
        assert auth_state.password not in r.text and NOVA not in r.text
    assert client.get("/api/auth/me").json()["usuario"]["perfis"] == ["PLANEJADOR"]


def test_troca_revoga_todas_as_sessoes_e_preserva_outro_usuario(client, auth_state):
    assert login(client, auth_state.email, auth_state.password).status_code == 200
    with TestClient(auth_state.app, client=("192.0.2.11", 50000)) as segunda, \
         TestClient(auth_state.app, client=("192.0.2.12", 50000)) as operador:
        assert login(segunda, auth_state.email, auth_state.password).status_code == 200
        assert login(operador, auth_state.operator_email, auth_state.password).status_code == 200
        r = client.post(API, json=dados(auth_state.password))
        assert r.status_code == 204 and not r.content
        assert client.get("/api/auth/me").status_code == 401
        assert segunda.get("/api/auth/me").status_code == 401
        assert operador.get("/api/auth/me").status_code == 200
        assert login(client, auth_state.email, auth_state.password).status_code == 401
        assert login(client, auth_state.email, NOVA).status_code == 200
        assert client.get("/api/auth/me").json()["usuario"]["perfis"] == ["PLANEJADOR"]
        with auth_state.engine.connect() as conn:
            hash_salvo = conn.scalar(text("SELECT senha_hash FROM usuarios WHERE id_usuario = :id"), {"id": auth_state.user_id})
        assert hash_salvo != NOVA


def test_operador_troca_senha_e_limite_de_tentativas(client, auth_state):
    assert login(client, auth_state.operator_email, auth_state.password).status_code == 200
    for _ in range(4):
        assert client.post(API, json=dados("Senha incorreta")).status_code == 400
    assert client.post(API, json=dados("Senha incorreta")).status_code == 429
    assert client.post(API, json=dados(auth_state.password)).status_code == 429
    assert client.get("/api/auth/me").status_code == 200
