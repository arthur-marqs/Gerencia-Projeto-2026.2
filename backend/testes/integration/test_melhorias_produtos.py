"""Regressão das melhorias do catálogo (usa a fixture PostgreSQL *_test)."""
from uuid import uuid4

import pytest


def login(seeded, operador=False):
    client, state = seeded.client, seeded.state
    assert client.post('/api/auth/login', json={'email': state.operator_email if operador else state.email, 'password': state.password}).status_code == 200
    return client


def dados(codigo='PRD-MEL05'):
    return {'codigo': codigo, 'nome': 'Produto temporário', 'unidade': 'un'}


def criar(client, **extras):
    r = client.post('/api/produtos', json={**dados(), **extras})
    assert r.status_code == 201, r.text
    return r.json()


def test_cadastro_com_familia_e_maquina(seeded_auth):
    client = login(seeded_auth)
    f = client.post('/api/families', json={'code': 'FAM-MEL05', 'name': 'Família teste'})
    m = client.post('/api/maquinas', json={'codigo': 'MAQ-MEL05', 'nome': 'Máquina teste'})
    assert f.status_code == m.status_code == 201
    p = criar(client, family_id=f.json()['id'], maquinas_ids=[m.json()['id_maquina']])
    assert p['family_id'] == f.json()['id']
    assert p['maquinas_ids'] == [m.json()['id_maquina']]
    assert client.get('/api/produtos').json() == [p]


@pytest.mark.parametrize('extra', [{'family_id': str(uuid4())}, {'maquinas_ids': [str(uuid4())]}])
def test_cadastro_atomico_com_vinculo_inexistente(seeded_auth, extra):
    client = login(seeded_auth)
    assert client.post('/api/produtos', json={**dados(), **extra}).status_code == 404
    assert client.get('/api/produtos').json() == []


def test_edicao_status_e_exclusao(seeded_auth):
    client = login(seeded_auth)
    p = criar(client)
    url = f"/api/produtos/{p['id_produto']}"
    r = client.put(url, json={**dados(), 'nome': 'Produto editado'})
    assert r.status_code == 200 and r.json()['nome'] == 'Produto editado'
    assert client.patch(url + '/status', json={'ativo': False}).json()['ativo'] is False
    assert client.patch(url + '/status', json={'ativo': True}).json()['ativo'] is True
    assert client.delete(url).status_code == 204
    assert client.get('/api/produtos').json() == []


def test_protege_produto_com_ordem_e_bloqueia_nova_ordem_apos_inativar(seeded_auth):
    client = login(seeded_auth)
    p = criar(client)
    url = f"/api/produtos/{p['id_produto']}"
    ordem = {'codigo': 'OP-MEL05', 'produto_id': p['id_produto'], 'quantidade': '10'}
    r = client.post('/api/ordens-producao', json=ordem, headers={'Idempotency-Key': str(uuid4())})
    assert r.status_code == 201, r.text
    assert client.delete(url).status_code == 409
    assert client.put(url, json={**dados(), 'unidade': 'kg'}).status_code == 409
    assert client.patch(url + '/status', json={'ativo': False}).status_code == 200
    r = client.post('/api/ordens-producao', json={**ordem, 'codigo': 'OP-MEL05-2'}, headers={'Idempotency-Key': str(uuid4())})
    assert 400 <= r.status_code < 500
    assert client.get('/api/produtos').json()[0]['unidade'] == 'un'


def test_operador_nao_gerencia_catalogo(seeded_auth):
    client = login(seeded_auth)
    p = criar(client)
    url = f"/api/produtos/{p['id_produto']}"
    client.post('/api/auth/logout')
    login(seeded_auth, operador=True)
    assert client.put(url, json=dados()).status_code == 403
    assert client.patch(url + '/status', json={'ativo': False}).status_code == 403
    assert client.delete(url).status_code == 403


def test_maquina_inativa_nao_pode_ser_associada_no_cadastro(seeded_auth):
    client = login(seeded_auth)
    m = client.post('/api/maquinas', json={'codigo': 'MAQ-MEL05', 'nome': 'Máquina teste'}).json()
    assert client.patch(f"/api/maquinas/{m['id_maquina']}/status", json={'ativo': False}).status_code == 200
    assert client.post('/api/produtos', json={**dados(), 'maquinas_ids': [m['id_maquina']]}).status_code == 422
    assert client.get('/api/produtos').json() == []
