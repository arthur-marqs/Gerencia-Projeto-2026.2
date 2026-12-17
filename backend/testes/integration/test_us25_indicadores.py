from datetime import date, datetime, timezone

import pytest
from sqlalchemy import text

from testes.integration.test_us13_sequencia_sugerida import (
    SUGESTOES, _login, _ordem, _post, _setup, cenario_ab,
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
        "aprovacoes_total": 0, "aprovacoes_com_setup": 0,
        "manual_minutos": None, "sugerido_minutos": None,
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
    assert fim["manual_minutos"] is None and fim["aprovado_minutos"] == 70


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


def test_zero_legitimo_e_aprovacao_manual_indisponivel(cenario_ab):
    client, state, a, _, ordens = cenario_ab
    plano, s = sugerir(client, [ordens[0]])
    _post(client, APROVACOES, {"origem": "manual", "origem_id": plano["id_planejamento"]})
    outro = _post(client, "/api/planejamentos", {"nome": "Legado", "ordens_ids": [ordens[1]]})
    _post(client, APROVACOES, {"origem": "manual", "origem_id": outro["id_planejamento"]})
    setup = consultar(client)["setup"]
    assert setup["manual_minutos"] == setup["sugerido_minutos"] == setup["aprovado_minutos"] == 0
    assert setup["diferenca_minutos"] == 0 and setup["reducao_percentual"] is None
    assert setup["aprovacoes_total"] == 2 and setup["aprovacoes_com_setup"] == 1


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
