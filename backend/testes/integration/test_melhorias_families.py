"""Regressão das melhorias de famílias: edição, vínculos e autorização."""

def _login(client, email, password):
    assert client.post("/api/auth/login", json={"email": email, "password": password}).status_code == 200


def _family(client, code):
    response = client.post("/api/families", json={"code": code, "name": code})
    assert response.status_code == 201, response.text
    return response.json()


def test_edita_familia_e_rejeita_versao_antiga(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)
    f = _family(client, "MEL-FAM-A")
    url = f"/api/families/{f['id']}"
    payload = {"code": f["code"], "name": "Novo nome", "version": f["version"]}
    response = client.put(url, json=payload)
    assert response.status_code == 200, response.text
    assert response.json()["version"] == f["version"] + 1
    assert client.put(url, json={**payload, "name": "Antigo"}).status_code == 409
    assert client.get("/api/families").json()[0]["name"] == "Novo nome"


def test_exclui_familia_sem_vinculo(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)
    f = _family(client, "MEL-FAM-LIVRE")
    url = f"/api/families/{f['id']}"
    assert client.delete(url).status_code == 204
    assert client.delete(url).status_code == 404
    assert client.get("/api/families").json() == []


def test_exclusao_preserva_produto_associado(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)
    f = _family(client, "MEL-FAM-PROD")
    response = client.post("/api/produtos", json={"codigo": "MEL-PRD", "nome": "Produto", "unidade": "un"})
    assert response.status_code == 201
    p = response.json()
    assert client.patch(f"/api/produtos/{p['id_produto']}/familia", json={"family_id": f["id"]}).status_code == 200
    assert client.get("/api/families").json()[0]["product_count"] == 1
    assert client.delete(f"/api/families/{f['id']}").status_code == 409
    assert client.get("/api/produtos").json()[0]["family_id"] == f["id"]


def test_exclusao_preserva_tempos_setup(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)
    a, b = _family(client, "MEL-FAM-A"), _family(client, "MEL-FAM-B")
    assert client.post("/api/tempos-setup", json={"familia_origem_id": a["id"], "familia_destino_id": b["id"], "tempo_setup_minutos": 30}).status_code == 201
    for f in (a, b):
        assert client.delete(f"/api/families/{f['id']}").status_code == 409
    assert len(client.get("/api/tempos-setup").json()) == 1


def test_operador_nao_edita_nem_exclui_familia(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)
    f = _family(client, "MEL-FAM-A")
    client.post("/api/auth/logout")
    _login(client, state.operator_email, state.password)
    url = f"/api/families/{f['id']}"
    assert client.put(url, json={"code": f["code"], "name": "Novo", "version": f["version"]}).status_code == 403
    assert client.delete(url).status_code == 403


def test_edicao_rejeita_codigo_duplicado(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)
    a, b = _family(client, "MEL-FAM-A"), _family(client, "MEL-FAM-B")
    assert client.put(f"/api/families/{b['id']}", json={"code": a["code"], "name": b["name"], "version": b["version"]}).status_code == 409
