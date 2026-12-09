"""Dashboard: autorização, agregação global, filtros e estados atuais."""
from sqlalchemy import text
from testes.integration.test_us13_sequencia_sugerida import _login
from testes.integration.test_us18_sequencia_aprovada import publicar, perfil_consulta

ROTA = '/api/dashboard'


def test_dashboard_exige_sessao_e_valida_periodo(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    assert client.get(ROTA).status_code == 401
    _login(client, state.email, state.password)
    assert client.get(ROTA, params={'periodo': '90'}).status_code == 422
    dados = client.get(ROTA).json()
    assert dados['planejador']['total'] == 0
    assert 'administrador' not in dados and 'execucao' not in dados


def test_dashboard_agrupa_todas_ordens_e_limita_previa(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    _, ordens = publicar(seeded_auth, 55)
    with state.engine.begin() as db:
        db.execute(text("UPDATE ordens_producao SET status='CONCLUIDA' WHERE id_ordem=:id"), {'id': ordens[-1]['id_ordem']})
        db.execute(text("UPDATE ordens_producao SET status='EM_EXECUCAO' WHERE id_ordem=:id"), {'id': ordens[-2]['id_ordem']})
        db.execute(text("UPDATE ordens_producao SET prazo=CURRENT_DATE-2 WHERE id_ordem=:id"), {'id': ordens[0]['id_ordem']})
    p = client.get(ROTA).json()['planejador']
    assert (p['total'], p['pendentes'], p['em_execucao'], p['concluidas'], p['atrasadas']) == (55, 53, 1, 1, 1)
    assert p['planejamentos'] == 1 and p['a_planejar_aprovacao'] == 0
    assert p['sem_familia_ativa'] == 1 and p['sem_maquina_ativa'] == 1
    _login(client, state.operator_email, state.password)
    dados = client.get(ROTA).json()
    assert 'planejador' not in dados and 'administrador' not in dados
    e = dados['execucao']
    assert (e['total'], e['pendentes'], e['em_execucao'], e['concluidas']) == (55, 53, 1, 1)
    assert len(e['proximas']) == 5 and e['proximas'][0]['posicao'] == 1
    assert e['filas'][0]['maquina_id'] is None and e['filas'][0]['total'] == 55


def test_periodo_usa_cadastro_e_aprovacao_sem_filtrar_catalogo(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    publicar(seeded_auth, 2)
    with state.engine.begin() as db:
        db.execute(text("UPDATE ordens_producao SET criado_em=now()-interval '45 days'"))
        db.execute(text("UPDATE planejamentos SET criado_em=now()-interval '45 days'"))
        db.execute(text("UPDATE aprovacoes_planejamento SET aprovado_em=now()-interval '45 days'"))
    p = client.get(ROTA, params={'periodo':'30'}).json()['planejador']
    assert p['total'] == 0 and p['planejamentos'] == 0 and p['produtos_ativos'] == 1
    _login(client, state.operator_email, state.password)
    assert client.get(ROTA, params={'periodo':'30'}).json()['execucao']['total'] == 0
    assert client.get(ROTA).json()['execucao']['total'] == 2


def test_admin_e_multiperfil_recebem_apenas_blocos_permitidos(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    perfil_consulta(state, 'ADMINISTRADOR')
    _login(client, state.operator_email, state.password)
    dados = client.get(ROTA).json()
    assert 'planejador' not in dados and 'execucao' not in dados
    with state.engine.begin() as db:
        total, ativos = db.execute(text('SELECT count(*), count(*) FILTER (WHERE ativo) FROM usuarios')).one()
        db.execute(text("INSERT INTO usuario_perfil(id_usuario,id_perfil) SELECT :id,id_perfil FROM perfis WHERE codigo IN ('OPERADOR','PLANEJADOR')"), {'id': state.operator_user_id})
    assert dados['administrador'] == {'total':total,'ativos':ativos,'inativos':total-ativos}
    dados = client.get(ROTA).json()
    assert all(k in dados for k in ('planejador','execucao','administrador'))
