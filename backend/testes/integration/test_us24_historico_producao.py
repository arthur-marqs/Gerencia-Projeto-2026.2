"""US24: histórico somente de concluídas, com registros reais e acesso de consulta."""
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import text

from testes.integration.test_us13_sequencia_sugerida import _login
from testes.integration.test_us18_sequencia_aprovada import publicar, perfil_consulta

ROTA = '/api/historico-producao'


@pytest.fixture
def historico(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    aprovada, ordens = publicar(seeded_auth, 4, 'US24')
    _login(client, state.operator_email, state.password)
    rota = f"/api/ordens-producao/{ordens[0]['id_ordem']}"
    inicio = client.post(f'{rota}/iniciar')
    assert inicio.status_code == 200, inicio.text
    interrupcoes = []
    for motivo in ['Falta de matéria-prima', 'Ajuste de ferramenta']:
        resposta = client.post(f'{rota}/interrupcoes', json={'motivo': motivo})
        assert resposta.status_code == 201, resposta.text
        interrupcoes.append(resposta.json())
    tempo = client.patch(f'{rota}/tempo-real', json={
        'tempo_real_execucao_minutos': '105.125', 'versao_tempo_real': 0,
    })
    assert tempo.status_code == 200, tempo.text
    final = client.post(f'{rota}/finalizar')
    assert final.status_code == 200, final.text
    segunda = f"/api/ordens-producao/{ordens[1]['id_ordem']}"
    assert client.post(f'{segunda}/iniciar').status_code == 200
    assert client.post(f'{segunda}/finalizar').status_code == 200
    assert client.post(f"/api/ordens-producao/{ordens[2]['id_ordem']}/iniciar").status_code == 200
    with state.engine.begin() as db:
        maquina_id = db.execute(text("""
            INSERT INTO maquinas (codigo, nome, ativo) VALUES ('M-US24', 'Prensa histórica', FALSE)
            RETURNING id_maquina
        """)).scalar_one()
        db.execute(text('UPDATE itens_aprovacao_planejamento SET maquina_id = :maquina WHERE ordem_id = :id'),
                   {'maquina': maquina_id, 'id': ordens[0]['id_ordem']})
        db.execute(text("""UPDATE ordens_producao SET prazo = '2026-01-20', prioridade = 'Alta',
                        duracao_estimada_minutos = 120 WHERE id_ordem = :id"""), {'id': ordens[0]['id_ordem']})
        db.execute(text('UPDATE produtos SET ativo = FALSE WHERE id_produto = :id'), {'id': ordens[0]['produto_id']})
    _login(client, state.email, state.password)
    return client, state, ordens, final.json(), interrupcoes


def test_lista_somente_concluidas_com_identificacao_e_execucao(historico):
    client, _, ordens, final, _ = historico
    resposta = client.get(ROTA)
    assert resposta.status_code == 200, resposta.text
    pagina = resposta.json()
    assert (pagina['pagina'], pagina['tamanho_pagina'], pagina['total'], pagina['total_paginas']) == (1, 20, 2, 1)
    assert [o['id_ordem'] for o in pagina['itens']] == [str(ordens[1]['id_ordem']), str(ordens[0]['id_ordem'])]
    ordem = pagina['itens'][1]
    assert ordem['produto_codigo'] == 'PROD-US24'
    assert ordem['produto_nome'] == 'Produto US18' and ordem['produto_unidade'] == 'UN'
    assert Decimal(ordem['quantidade']) == 10
    assert ordem['maquina_codigo'] == 'M-US24' and ordem['maquina_nome'] == 'Prensa histórica'
    assert ordem['prazo'] == '2026-01-20' and ordem['prioridade'] == 'Alta'
    assert ordem['duracao_estimada_minutos'] == 120
    for campo in ('iniciado_em', 'concluido_em', 'tempo_real_execucao_minutos'):
        assert ordem[campo] == final[campo]
    assert 'interrupcoes' not in ordem


def test_detalhes_preservam_dados_e_interrupcoes_sem_gravar(historico):
    client, state, ordens, final, interrupcoes = historico
    rota = f"{ROTA}/{ordens[0]['id_ordem']}"
    def registros():
        with state.engine.connect() as db:
            return [db.execute(text(f'SELECT * FROM {tabela}')).all() for tabela in (
                'ordens_producao', 'interrupcoes_producao', 'itens_aprovacao_planejamento',
            )]
    anteriores = registros()
    for _ in range(2):
        assert client.get(ROTA).status_code == 200
        resposta = client.get(rota)
        assert resposta.status_code == 200, resposta.text
        detalhe = resposta.json()
        assert detalhe['interrupcoes'] == interrupcoes
        assert detalhe['tempo_real_execucao_minutos'] == final['tempo_real_execucao_minutos']
    assert registros() == anteriores
    assert client.get(f"/api/ordens-producao/{ordens[0]['id_ordem']}").json() == final | {
        'prazo': '2026-01-20', 'prioridade': 'Alta', 'duracao_estimada_minutos': 120,
    }


@pytest.mark.parametrize('busca,indices', [(' us24-004 ', [0]), ('us24-', [1, 0]), ('004', [0]), ('US24-002', []), ('inexistente', []), ('%', []), ('_', [])])
def test_busca_codigo_parcial_sem_diferenciar_maiusculas_e_sem_curingas(historico, busca, indices):
    client, _, ordens, _, _ = historico
    resposta = client.get(ROTA, params={'codigo': busca})
    assert resposta.status_code == 200, resposta.text
    assert [o['id_ordem'] for o in resposta.json()['itens']] == [str(ordens[i]['id_ordem']) for i in indices]
    assert resposta.json()['total'] == len(indices)


def test_dados_nao_registrados_sao_nulos_sem_calculo_de_tempo(historico):
    client, _, ordens, _, _ = historico
    detalhe = client.get(f"{ROTA}/{ordens[1]['id_ordem']}").json()
    assert detalhe['iniciado_em'] and detalhe['concluido_em']
    for campo in ('tempo_real_execucao_minutos', 'duracao_estimada_minutos', 'maquina_id', 'maquina_codigo', 'maquina_nome', 'prioridade', 'prazo'):
        assert detalhe[campo] is None
    assert detalhe['interrupcoes'] == []


def test_paginacao_sem_repetir_ou_omitir_e_detalhes_fora_da_pagina(historico):
    client, _, ordens, _, _ = historico
    recebidas = []
    for pagina in (1, 2):
        resposta = client.get(ROTA, params={'pagina': pagina, 'tamanho_pagina': 1}).json()
        assert resposta['total'] == 2 and resposta['total_paginas'] == 2
        recebidas.extend(o['id_ordem'] for o in resposta['itens'])
    assert recebidas == [str(ordens[1]['id_ordem']), str(ordens[0]['id_ordem'])]
    assert client.get(ROTA, params={'pagina': 3, 'tamanho_pagina': 1}).json()['itens'] == []
    assert client.get(f"{ROTA}/{ordens[0]['id_ordem']}").status_code == 200


def test_concluida_legada_sem_aprovacao_ou_datas_nao_recebe_maquina_ficticia(seeded_auth):
    from app.models.ordem_producao import OrdemProducao
    client, state = seeded_auth.client, seeded_auth.state
    _, ordens = publicar(seeded_auth, 1, 'LEGADO')
    with state.engine.begin() as db:
        ordem_id = db.execute(OrdemProducao.__table__.insert().values(
            codigo='CONCLUIDA-LEGADA', produto_id=ordens[0]['produto_id'], quantidade=5,
            criado_por=state.user_id, status='CONCLUIDA',
        ).returning(OrdemProducao.id_ordem)).scalar_one()
    detalhe = client.get(f'{ROTA}/{ordem_id}').json()
    assert detalhe['codigo'] == 'CONCLUIDA-LEGADA'
    assert detalhe['maquina_id'] is None and detalhe['iniciado_em'] is None and detalhe['concluido_em'] is None
    assert detalhe['tempo_real_execucao_minutos'] is None and detalhe['interrupcoes'] == []


def test_historico_vazio(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)
    resposta = client.get(ROTA)
    assert resposta.status_code == 200
    assert resposta.json() == dict(pagina=1, tamanho_pagina=20, total=0, total_paginas=0, itens=[])


@pytest.mark.parametrize('parametros', [{'pagina': 0}, {'pagina': -1}, {'pagina': 'abc'}, {'tamanho_pagina': 0}, {'tamanho_pagina': 101}, {'codigo': 'x' * 51}])
def test_rejeita_parametros_invalidos(seeded_auth, parametros):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)
    assert client.get(ROTA, params=parametros).status_code == 422


def test_nao_expoe_pendente_em_execucao_ou_inexistente(historico):
    client, _, ordens, _, _ = historico
    for id_ordem in (ordens[2]['id_ordem'], ordens[3]['id_ordem'], uuid4()):
        assert client.get(f'{ROTA}/{id_ordem}').status_code == 404


@pytest.mark.parametrize('perfil', [None, 'OPERADOR', 'ADMINISTRADOR'])
def test_permissoes_na_lista_e_detalhes(historico, perfil):
    client, state, ordens, _, _ = historico
    client.cookies.clear()
    if perfil:
        perfil_consulta(state, perfil)
        _login(client, state.operator_email, state.password)
    for caminho in (ROTA, f"{ROTA}/{ordens[0]['id_ordem']}"):
        assert client.get(caminho).status_code == (403 if perfil else 401)


@pytest.mark.parametrize('metodo', ['post', 'put', 'patch', 'delete'])
def test_rotas_historico_nao_oferecem_escrita(historico, metodo):
    client, _, ordens, _, _ = historico
    for caminho in (ROTA, f"{ROTA}/{ordens[0]['id_ordem']}"):
        assert getattr(client, metodo)(caminho).status_code == 405
