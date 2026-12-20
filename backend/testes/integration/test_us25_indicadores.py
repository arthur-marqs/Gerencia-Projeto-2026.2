from datetime import date, datetime, timezone
from importlib import import_module

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text

from testes.integration.test_us13_sequencia_sugerida import (
    SUGESTOES, _login, _maquina_cenario, _ordem, _post, _setup, cenario_ab,
)
from testes.integration.test_melhorias_gestao_planejamento import _plano
from testes.integration.test_us18_sequencia_aprovada import perfil_consulta

ROTA = "/api/indicadores"
APROVACOES = "/api/planejamentos/aprovacoes"


def consultar(client, **params):
    resposta = client.get(ROTA, params=params)
    assert resposta.status_code == 200, resposta.text
    return resposta.json()


def sugerir(client, ordens):
    plano = _plano(client, ordens)
    sugestao = _post(client, SUGESTOES, {
        "ordens_ids": ordens, "planejamento_id": plano["id_planejamento"],
    })
    return plano, sugestao


def test_vazio_e_filtros_invalidos(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)
    dados = consultar(client)
    assert dados["setup"] == {
        "planejamentos_com_sugestao": 0, "planejamentos_comparaveis": 0,
        "planejamentos_com_previsao_manual": 0,
        "aprovacoes_total": 0, "aprovacoes_com_setup": 0,
        "manual_minutos": None, "manual_comparavel_minutos": None, "sugerido_minutos": None,
        "sugerido_comparavel_minutos": None, "aprovado_minutos": None,
        "diferenca_minutos": None, "reducao_percentual": None,
    }
    assert dados["prazos"] == {
        "total_concluidas": 0, "dentro_prazo": 0, "com_atraso": 0,
        "sem_prazo": 0, "sem_data_conclusao": 0, "total_avaliavel": 0,
        "percentual_dentro_prazo": None, "percentual_com_atraso": None,
    }
    assert client.get(ROTA, params={"data_inicio": "2026-12-11", "data_fim": "2026-12-10"}).status_code == 422
    assert client.get(ROTA, params={"data_inicio": "data"}).status_code == 422


@pytest.mark.parametrize("perfil", [None, "OPERADOR", "ADMINISTRADOR", "PLANEJADOR"])
def test_acesso(seeded_auth, perfil):
    client, state = seeded_auth.client, seeded_auth.state
    if perfil is None:
        assert client.get(ROTA).status_code == 401
    else:
        perfil_consulta(state, perfil)
        _login(client, state.operator_email, state.password)
        assert client.get(ROTA).status_code == (200 if perfil == "PLANEJADOR" else 403)


def test_multiplo_perfil(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    with state.engine.begin() as db:
        db.execute(text("""INSERT INTO usuario_perfil (id_usuario, id_perfil)
            SELECT :id, id_perfil FROM perfis WHERE codigo = 'PLANEJADOR'"""),
            {"id": state.operator_user_id})
    _login(client, state.operator_email, state.password)
    assert client.get(ROTA).status_code == 200


def test_ultima_geracao_por_periodo_preserva_historico(cenario_ab):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    plano, s1 = sugerir(client, ordens)
    assert consultar(client)["setup"]["manual_minutos"] == 50
    with state.engine.begin() as db:
        db.execute(text("UPDATE tempos_setup_familias SET tempo_setup_minutos = 40 WHERE familia_origem_id = :a"), {"a": a})
    s2 = _post(client, SUGESTOES, {
        "ordens_ids": ordens, "planejamento_id": plano["id_planejamento"],
    })
    aprovacao = _post(client, APROVACOES, {
        "origem": "manual", "origem_id": plano["id_planejamento"],
        "comparacao_sugestao_id": s2["id_sugestao"],
    })
    with state.engine.begin() as db:
        for sugestao, quando in [(s1, "2026-12-10T02:59:59+00:00"), (s2, "2026-12-10T03:00:00+00:00")]:
            db.execute(text("UPDATE sugestoes_planejamento SET criado_em = CAST(:ts AS timestamptz) WHERE id_sugestao = :id"),
                       {"ts": quando, "id": sugestao["id_sugestao"]})
        db.execute(text("UPDATE aprovacoes_planejamento SET aprovado_em = '2026-12-11T03:00:00+00:00' WHERE id_aprovacao = :id"),
                   {"id": aprovacao["id_aprovacao"]})
        db.execute(text("UPDATE tempos_setup_familias SET tempo_setup_minutos = 99"))

    setup = consultar(client)["setup"]
    assert setup["planejamentos_com_sugestao"] == setup["planejamentos_comparaveis"] == 1
    assert (setup["manual_minutos"], setup["sugerido_minutos"], setup["aprovado_minutos"]) == (70, 30, 70)
    assert setup["diferenca_minutos"] == 40
    assert setup["reducao_percentual"] == 57.14
    dia9 = consultar(client, data_inicio="2026-12-09", data_fim="2026-12-09")["setup"]
    assert (dia9["manual_minutos"], dia9["sugerido_minutos"], dia9["aprovado_minutos"]) == (50, 20, None)
    dia10 = consultar(client, data_inicio="2026-12-10", data_fim="2026-12-10")["setup"]
    assert (dia10["manual_minutos"], dia10["sugerido_minutos"], dia10["aprovado_minutos"]) == (70, 30, None)
    fim = consultar(client, data_inicio="2026-12-11")["setup"]
    assert fim["manual_minutos"] == fim["aprovado_minutos"] == 70
    assert fim["planejamentos_com_previsao_manual"] == 1
    assert fim["planejamentos_com_sugestao"] == fim["planejamentos_comparaveis"] == 0
    for campo in ("manual_comparavel_minutos", "sugerido_minutos", "sugerido_comparavel_minutos",
                  "diferenca_minutos", "reducao_percentual"):
        assert fim[campo] is None


@pytest.mark.parametrize("catalogo_alterado", [False, True])
def test_comparacao_legada_apos_migracao(cenario_ab, catalogo_alterado):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    plano, sugestao = sugerir(client, ordens)
    idp = plano["id_planejamento"]
    comparacao = client.get(f"/api/planejamentos/{idp}/comparacao")
    assert comparacao.status_code == 200, comparacao.text
    assert comparacao.json()["setup"]["manual_minutos"] == 50
    assert comparacao.json()["setup"]["sugerido_minutos"] == 20

    # Executa o DDL de downgrade/upgrade da revisão real na mesma transação
    # do banco isolado da fixture. O schema termina em head e não alteramos
    # a tabela alembic_version nem a configuração de outro banco.
    assert state.engine.url.database.endswith("_test")
    revisao = import_module("migrations.versions.f81b2d7e25a0_registra_tempos_setup_us25")
    with state.engine.begin() as db:
        with Operations.context(MigrationContext.configure(db)):
            revisao.downgrade()
            revisao.upgrade()
        assert db.scalar(text("SELECT tempo_setup_manual_minutos FROM sugestoes_planejamento WHERE id_sugestao = :id"),
                         {"id": sugestao["id_sugestao"]}) is None
        if catalogo_alterado:
            db.execute(text("UPDATE tempos_setup_familias SET tempo_setup_minutos = 99"))

    setup = consultar(client)["setup"]
    assert setup["sugerido_minutos"] == 20
    if catalogo_alterado:
        assert client.get(f"/api/planejamentos/{idp}/comparacao").status_code == 409
        assert setup["manual_minutos"] is None
        assert setup["manual_comparavel_minutos"] is None
        assert setup["diferenca_minutos"] is None
        assert setup["reducao_percentual"] is None
        assert setup["planejamentos_comparaveis"] == 0
    else:
        comparacao = client.get(f"/api/planejamentos/{idp}/comparacao")
        assert comparacao.status_code == 200, comparacao.text
        assert comparacao.json()["setup"]["manual_minutos"] == 50
        assert comparacao.json()["setup"]["sugerido_minutos"] == 20
        assert setup["manual_minutos"] == setup["manual_comparavel_minutos"] == 50
        assert setup["sugerido_comparavel_minutos"] == 20
        assert setup["diferenca_minutos"] == 30
        assert setup["reducao_percentual"] == 60
        assert setup["planejamentos_comparaveis"] == setup["planejamentos_com_previsao_manual"] == 1
    # GET não grava um snapshot histórico nem sobrescreve outros registros.
    with state.engine.connect() as db:
        assert db.scalar(text("SELECT tempo_setup_manual_minutos FROM sugestoes_planejamento WHERE id_sugestao = :id"),
                         {"id": sugestao["id_sugestao"]}) is None


def test_legado_usa_maquinas_manuais_e_nao_distribuicao_sugerida(cenario_ab):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    m1 = _maquina_cenario(client)
    m2 = _post(client, "/api/maquinas", {"codigo": "M02", "nome": "Máquina M02"})["id_maquina"]
    produto = client.get(f"/api/ordens-producao/{ordens[1]}").json()["produto_id"]
    assert client.put(f"/api/produtos/{produto}/maquinas", json={"maquinas_ids": [m1, m2]}).status_code == 200
    _, sugestao = sugerir(client, ordens)
    assert sugestao["tempo_setup_original_minutos"] == sugestao["tempo_setup_total_minutos"] == 0
    with state.engine.begin() as db:
        db.execute(text("UPDATE sugestoes_planejamento SET tempo_setup_manual_minutos = NULL WHERE id_sugestao = :id"),
                   {"id": sugestao["id_sugestao"]})
    setup = consultar(client)["setup"]
    assert setup["manual_minutos"] == setup["manual_comparavel_minutos"] == 50
    assert setup["sugerido_minutos"] == 0
    assert setup["diferenca_minutos"] == 50
    assert setup["reducao_percentual"] == 100


@pytest.mark.parametrize("tipo", ["com_setup", "zero", "ausente"])
def test_aprovacao_manual_sem_sugestao_nos_indicadores(cenario_ab, tipo):
    client, state, a, b, ordens = cenario_ab
    if tipo != "ausente":
        _setup(client, a, b, 20)
        _setup(client, b, a, 30)
    plano = _plano(client, ordens[:1] if tipo == "zero" else ordens)
    aprovada = _post(client, APROVACOES, {"origem": "manual", "origem_id": plano["id_planejamento"]})
    with state.engine.begin() as db:
        db.execute(text("UPDATE aprovacoes_planejamento SET aprovado_em = '2026-12-10T03:00:00+00:00' WHERE id_aprovacao = :id"), {"id": aprovada["id_aprovacao"]})
    esperado = {"com_setup": 50, "zero": 0, "ausente": None}[tipo]
    setup = consultar(client, data_inicio="2026-12-10", data_fim="2026-12-10")["setup"]
    assert setup["manual_minutos"] == setup["aprovado_minutos"] == esperado
    assert setup["planejamentos_com_previsao_manual"] == (0 if esperado is None else 1)
    assert setup["planejamentos_com_sugestao"] == setup["planejamentos_comparaveis"] == 0
    for campo in ("sugerido_minutos", "manual_comparavel_minutos", "sugerido_comparavel_minutos", "diferenca_minutos", "reducao_percentual"):
        assert setup[campo] is None
    outro_dia = consultar(client, data_inicio="2026-12-09", data_fim="2026-12-09")["setup"]
    assert outro_dia["manual_minutos"] is None and outro_dia["aprovado_minutos"] is None


@pytest.mark.parametrize("com_geracao_anterior", [False, True])
def test_aprovacao_manual_depois_de_sugestao_sem_previsao_manual(cenario_ab, com_geracao_anterior):
    client, state, a, b, ordens = cenario_ab
    # A sugestão separa A e B em máquinas distintas, mas a fila manual
    # A -> B -> A continua na M01 e ainda não tem setups cadastrados.
    m1 = _maquina_cenario(client)
    m2 = _post(client, "/api/maquinas", {"codigo": "M02", "nome": "Máquina M02"})["id_maquina"]
    produto = client.get(f"/api/ordens-producao/{ordens[1]}").json()["produto_id"]
    assert client.put(f"/api/produtos/{produto}/maquinas", json={"maquinas_ids": [m1, m2]}).status_code == 200
    plano = _plano(client, ordens)
    parametros = {"ordens_ids": ordens, "planejamento_id": plano["id_planejamento"]}
    if com_geracao_anterior:
        # A geração anterior tem previsão manual válida, mas a selecionada
        # no período será a mais recente, após a retirada dos tempos.
        _setup(client, a, b, 20)
        _setup(client, b, a, 30)
        anterior = _post(client, SUGESTOES, parametros)
        assert consultar(client)["setup"]["manual_minutos"] == 50
        cadastros = client.get("/api/tempos-setup")
        assert cadastros.status_code == 200, cadastros.text
        for cadastro in cadastros.json():
            resposta = client.delete(f"/api/tempos-setup/{cadastro['id_tempo_setup']}",
                                      params={"atualizado_em": cadastro["atualizado_em"]})
            assert resposta.status_code == 204, resposta.text

    sugestao = _post(client, SUGESTOES, parametros)
    assert sugestao["tempo_setup_total_minutos"] == 0
    setup = consultar(client)["setup"]
    assert setup["manual_minutos"] is None
    assert setup["planejamentos_comparaveis"] == 0

    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    aprovada = _post(client, APROVACOES, {"origem": "manual", "origem_id": plano["id_planejamento"]})
    with state.engine.begin() as db:
        assert db.scalar(text("SELECT tempo_setup_manual_minutos FROM sugestoes_planejamento WHERE id_sugestao = :id"),
                         {"id": sugestao["id_sugestao"]}) is None
        assert db.scalar(text("SELECT tempo_setup_previsto_minutos FROM aprovacoes_planejamento WHERE id_aprovacao = :id"),
                         {"id": aprovada["id_aprovacao"]}) == 50
        if com_geracao_anterior:
            db.execute(text("UPDATE sugestoes_planejamento SET criado_em = '2026-12-10T03:00:00+00:00' WHERE id_sugestao = :id"),
                       {"id": anterior["id_sugestao"]})
        db.execute(text("UPDATE sugestoes_planejamento SET criado_em = '2026-12-10T04:00:00+00:00' WHERE id_sugestao = :id"),
                   {"id": sugestao["id_sugestao"]})
        db.execute(text("UPDATE aprovacoes_planejamento SET aprovado_em = '2026-12-11T03:00:00+00:00' WHERE id_aprovacao = :id"),
                   {"id": aprovada["id_aprovacao"]})

    for params, manual, sugerido, aprovado, total_sugestoes in (
        ({}, 50, 0, 50, 1),
        ({"data_inicio": "2026-12-10", "data_fim": "2026-12-10"}, None, 0, None, 1),
        ({"data_inicio": "2026-12-11", "data_fim": "2026-12-11"}, 50, None, 50, 0),
        ({"data_inicio": "2026-12-10", "data_fim": "2026-12-11"}, 50, 0, 50, 1),
    ):
        setup = consultar(client, **params)["setup"]
        assert (setup["manual_minutos"], setup["sugerido_minutos"], setup["aprovado_minutos"]) == (manual, sugerido, aprovado)
        assert setup["planejamentos_com_sugestao"] == total_sugestoes
        assert setup["planejamentos_com_previsao_manual"] == (0 if manual is None else 1)
        assert setup["planejamentos_comparaveis"] == 0
        for campo in ("manual_comparavel_minutos", "sugerido_comparavel_minutos",
                      "diferenca_minutos", "reducao_percentual"):
            assert setup[campo] is None

    # Outro plano tem uma comparação completa de 50 x 20. A aprovação
    # posterior do primeiro plano deve ampliar o total manual, não a base
    # comparável nem o percentual de redução.
    outras = [_ordem(client, f"US25-COMPARAVEL-{i}", familia)["id_ordem"]
              for i, familia in enumerate([a, b, a])]
    _, outra_sugestao = sugerir(client, outras)
    _post(client, APROVACOES, {"origem": "sugerida", "origem_id": outra_sugestao["id_sugestao"]})
    setup = consultar(client)["setup"]
    assert setup["manual_minutos"] == 100
    assert setup["manual_comparavel_minutos"] == 50
    assert setup["sugerido_minutos"] == setup["sugerido_comparavel_minutos"] == 20
    assert setup["aprovado_minutos"] == 70
    assert (setup["diferenca_minutos"], setup["reducao_percentual"]) == (30, 60)
    assert setup["planejamentos_com_previsao_manual"] == setup["planejamentos_com_sugestao"] == 2
    assert setup["planejamentos_comparaveis"] == 1


@pytest.mark.parametrize("legado", [False, True])
def test_total_manual_nao_distorce_comparacao_nem_duplica_plano(cenario_ab, legado):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    plano, sugestao = sugerir(client, ordens)
    # Aprovar a manual de um plano que tem sugestão não duplica seus 50 minutos.
    _post(client, APROVACOES, {"origem": "manual", "origem_id": plano["id_planejamento"],
                              "comparacao_sugestao_id": sugestao["id_sugestao"]})
    outras = [_ordem(client, f"US25-DIRETA-{i}", familia)["id_ordem"]
              for i, familia in enumerate([a, b, a])]
    outra = _plano(client, outras)
    _post(client, APROVACOES, {"origem": "manual", "origem_id": outra["id_planejamento"]})
    with state.engine.begin() as db:
        if legado:
            # Sem mudar os dados assinados, a previsão será recuperada.
            db.execute(text("UPDATE sugestoes_planejamento SET tempo_setup_manual_minutos = NULL WHERE id_sugestao = :id"),
                       {"id": sugestao["id_sugestao"]})
        else:
            # Snapshots persistidos continuam utilizáveis mesmo com outra matriz.
            db.execute(text("UPDATE tempos_setup_familias SET tempo_setup_minutos = 99"))
    setup = consultar(client)["setup"]
    assert setup["planejamentos_com_previsao_manual"] == 2
    assert setup["planejamentos_com_sugestao"] == setup["planejamentos_comparaveis"] == 1
    assert setup["manual_minutos"] == setup["aprovado_minutos"] == 100
    assert setup["manual_comparavel_minutos"] == 50
    assert setup["sugerido_minutos"] == setup["sugerido_comparavel_minutos"] == 20
    assert setup["diferenca_minutos"] == 30
    assert setup["reducao_percentual"] == 60


def test_comparacao_parcial_e_aprovacao_legada(cenario_ab):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    _, s1 = sugerir(client, ordens)
    ordens2 = [_ordem(client, f"US25-{i}", familia)["id_ordem"] for i, familia in enumerate([a, b, a])]
    _, s2 = sugerir(client, ordens2)
    aprovada = _post(client, APROVACOES, {"origem": "sugerida", "origem_id": s2["id_sugestao"]})
    with state.engine.begin() as db:
        db.execute(text("UPDATE sugestoes_planejamento SET tempo_setup_manual_minutos = NULL WHERE id_sugestao = :id"),
                   {"id": s2["id_sugestao"]})
        db.execute(text("UPDATE aprovacoes_planejamento SET tempo_setup_previsto_minutos = NULL WHERE id_aprovacao = :id"),
                   {"id": aprovada["id_aprovacao"]})
    # Outra sugestão avulsa para as mesmas ordens não representa um novo planejamento.
    _post(client, SUGESTOES, {"ordens_ids": ordens})
    # A matriz mudou: as assinaturas antigas não confirmam uma recuperação.
    # O snapshot existente de s1 continua utilizável.
    with state.engine.begin() as db:
        db.execute(text("UPDATE tempos_setup_familias SET tempo_setup_minutos = 99"))
    setup = consultar(client)["setup"]
    assert setup["planejamentos_com_sugestao"] == 2
    assert setup["planejamentos_comparaveis"] == 1
    assert (setup["manual_minutos"], setup["sugerido_minutos"], setup["sugerido_comparavel_minutos"]) == (50, 40, 20)
    assert (setup["diferenca_minutos"], setup["reducao_percentual"]) == (30, 60)
    assert (setup["aprovacoes_total"], setup["aprovacoes_com_setup"], setup["aprovado_minutos"]) == (1, 1, 20)
    with state.engine.begin() as db:
        db.execute(text("UPDATE sugestoes_planejamento SET tempo_setup_manual_minutos = NULL"))
    setup = consultar(client)["setup"]
    assert setup["sugerido_minutos"] == 40
    assert setup["manual_minutos"] is None and setup["reducao_percentual"] is None


@pytest.mark.parametrize("legado", [False, True])
def test_zero_legitimo_e_aprovacao_manual_indisponivel(cenario_ab, legado):
    client, state, a, _, ordens = cenario_ab
    plano, s = sugerir(client, [ordens[0]])
    _post(client, APROVACOES, {"origem": "manual", "origem_id": plano["id_planejamento"]})
    outro = _post(client, "/api/planejamentos", {"nome": "Legado", "ordens_ids": [ordens[1]]})
    _post(client, APROVACOES, {"origem": "manual", "origem_id": outro["id_planejamento"]})
    if legado:
        with state.engine.begin() as db:
            db.execute(text("UPDATE sugestoes_planejamento SET tempo_setup_manual_minutos = NULL WHERE id_sugestao = :id"),
                       {"id": s["id_sugestao"]})
    setup = consultar(client)["setup"]
    assert setup["manual_minutos"] == setup["sugerido_minutos"] == setup["aprovado_minutos"] == 0
    assert setup["diferenca_minutos"] == 0 and setup["reducao_percentual"] is None
    assert setup["aprovacoes_total"] == 2 and setup["aprovacoes_com_setup"] == 1
    assert setup["planejamentos_com_previsao_manual"] == setup["planejamentos_comparaveis"] == 1


def test_prazos_reais_filtro_fuso_e_atualizacao(cenario_ab):
    client, state, a, b, ordens = cenario_ab
    sem_data = _ordem(client, "US25-SEM-DATA", a)["id_ordem"]
    pendente = _ordem(client, "US25-PENDENTE", b)["id_ordem"]
    assert consultar(client)["prazos"]["total_concluidas"] == 0
    prazo = date(2026, 12, 10)
    registros = [
        (ordens[0], prazo, datetime(2026, 12, 11, 2, 59, 59, tzinfo=timezone.utc)),
        (ordens[1], prazo, datetime(2026, 12, 11, 3, 0, 0, tzinfo=timezone.utc)),
        (ordens[2], None, datetime(2026, 12, 11, 4, 0, 0, tzinfo=timezone.utc)),
        (sem_data, prazo, None),
    ]
    with state.engine.begin() as db:
        for ordem, limite, conclusao in registros:
            db.execute(text("""UPDATE ordens_producao SET status = 'CONCLUIDA', prazo = :prazo,
                               concluido_em = :conclusao WHERE id_ordem = :id"""),
                       {"prazo": limite, "conclusao": conclusao, "id": ordem})
        db.execute(text("UPDATE ordens_producao SET prazo = :prazo WHERE id_ordem = :id"),
                   {"prazo": prazo, "id": pendente})

    prazos = consultar(client)["prazos"]
    assert prazos == {
        "total_concluidas": 4, "dentro_prazo": 1, "com_atraso": 1,
        "sem_prazo": 1, "sem_data_conclusao": 1, "total_avaliavel": 2,
        "percentual_dentro_prazo": 50.0, "percentual_com_atraso": 50.0,
    }
    dia10 = consultar(client, data_fim="2026-12-10")["prazos"]
    assert dia10["total_concluidas"] == dia10["dentro_prazo"] == 1
    assert dia10["percentual_dentro_prazo"] == 100
    dia11 = consultar(client, data_inicio="2026-12-11", data_fim="2026-12-11")["prazos"]
    assert (dia11["total_concluidas"], dia11["com_atraso"], dia11["sem_prazo"]) == (2, 1, 1)
    assert dia11["percentual_com_atraso"] == 100
