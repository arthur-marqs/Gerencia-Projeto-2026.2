from datetime import date, timedelta
from uuid import uuid4


def preparar(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    assert client.post('/api/auth/login', json={'email': state.email, 'password': state.password}).status_code == 200
    r = client.post('/api/produtos', json={'codigo':'PRD-MEL07','nome':'Produto teste','unidade':'un'})
    assert r.status_code == 201, r.text
    dados = {'codigo':'OP-MEL07','produto_id':r.json()['id_produto'],'quantidade':'12.500',
             'prazo':(date.today()+timedelta(days=5)).isoformat(),'prioridade':'Alta','duracao_estimada_minutos':60}
    return client, dados


def criar(client, dados, chave=None):
    return client.post('/api/ordens-producao', json=dados, headers={'Idempotency-Key':chave or str(uuid4())})


def test_cadastro_completo_e_idempotencia(seeded_auth):
    client,dados = preparar(seeded_auth)
    chave = str(uuid4())
    r = criar(client,dados,chave)
    assert r.status_code == 201, r.text
    assert r.json()['prazo'] == dados['prazo'] and r.json()['duracao_estimada_minutos'] == 60
    assert criar(client,dados,chave).status_code == 200
    assert criar(client,{**dados,'duracao_estimada_minutos':61},chave).status_code == 409
    assert len(client.get('/api/ordens-producao').json()) == 1


def test_edicao_atomica_e_conflito(seeded_auth):
    client,dados = preparar(seeded_auth)
    r = criar(client,dados)
    assert r.status_code == 201, r.text
    url = '/api/ordens-producao/'+r.json()['id_ordem']
    alteracao = {**dados,'codigo':'OP-MEL07-V2','quantidade':'15','prioridade':'Baixa','duracao_estimada_minutos':90,'anterior':dados}
    assert client.put(url+'/dados',json={**alteracao,'duracao_estimada_minutos':0}).status_code == 422
    assert client.get(url).json()['codigo'] == dados['codigo']
    r = client.put(url+'/dados',json=alteracao)
    assert r.status_code == 200, r.text
    assert r.json()['codigo'] == 'OP-MEL07-V2' and r.json()['duracao_estimada_minutos'] == 90
    assert client.put(url+'/dados',json=alteracao).status_code == 409


def test_exclusao_e_repeticao_do_cadastro(seeded_auth):
    client,dados = preparar(seeded_auth)
    chave = str(uuid4())
    r = criar(client,dados,chave)
    assert r.status_code == 201, r.text
    url = '/api/ordens-producao/'+r.json()['id_ordem']
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404
    assert criar(client,dados,chave).status_code == 409
    assert client.get('/api/ordens-producao').json() == []


def test_protecao_de_ordem_vinculada(seeded_auth):
    client,dados = preparar(seeded_auth)
    r = criar(client,dados)
    assert r.status_code == 201, r.text
    oid = r.json()['id_ordem']
    r = client.post('/api/planejamentos',json={'nome':'Planejamento MEL07','ordens_ids':[oid]})
    assert r.status_code == 201, r.text
    url = '/api/ordens-producao/'+oid
    assert 'Planejamento' in client.get('/api/ordens-producao/vinculos').json()[oid]
    assert client.delete(url).status_code == 409
    assert client.put(url+'/dados',json={**dados,'quantidade':'20','anterior':dados}).status_code == 409


def test_operador_nao_pode_editar_ou_excluir(seeded_auth):
    client,dados = preparar(seeded_auth)
    r = criar(client,dados)
    assert r.status_code == 201, r.text
    url = '/api/ordens-producao/'+r.json()['id_ordem']
    client.post('/api/auth/logout')
    state = seeded_auth.state
    assert client.post('/api/auth/login',json={'email':state.operator_email,'password':state.password}).status_code == 200
    assert client.put(url+'/dados',json={**dados,'anterior':dados}).status_code == 403
    assert client.delete(url).status_code == 403
    assert client.get('/api/ordens-producao/vinculos').status_code == 403
