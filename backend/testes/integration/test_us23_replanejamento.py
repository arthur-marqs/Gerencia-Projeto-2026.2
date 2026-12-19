from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from threading import Barrier, Event

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, text

from testes.integration.test_melhorias_gestao_planejamento import _plano
from testes.integration.test_us13_sequencia_sugerida import (
    _login, _maquina_cenario, _ordem, _post, _setup, cenario_ab,
)


APROVACOES = "/api/planejamentos/aprovacoes"
ORDENS = "/api/ordens-producao"


def _aprovar(client, ordens):
    plano = _plano(client, ordens)
    aprovado = _post(client, APROVACOES, {"origem": "manual", "origem_id": plano["id_planejamento"]})
    return f"{APROVACOES}/{aprovado['id_aprovacao']}"


def _publicacao(client, rota):
    resposta = client.get(f"{rota}/itens")
    assert resposta.status_code == 200, resposta.text
    return resposta.json()["itens"]


def _gerar(client, rota):
    resposta = client.post(f"{rota}/replanejamentos")
    assert resposta.status_code == 200, resposta.text
    proposta = resposta.json()
    return proposta, f"{rota}/replanejamentos/{proposta['id_replanejamento']}"


def _maquina_alternativa(client, ordens):
    original = _maquina_cenario(client)
    alternativa = _post(client, "/api/maquinas", {"codigo": "M02", "nome": "Máquina alternativa"})["id_maquina"]
    for ordem in ordens:
        produto = client.get(f"{ORDENS}/{ordem}").json()["produto_id"]
        resposta = client.put(f"/api/produtos/{produto}/maquinas", json={"maquinas_ids": [original, alternativa]})
        assert resposta.status_code == 200
    return original, alternativa


def test_us23_sem_alteracao_e_sem_perfil_planejador(cenario_ab):
    client, state, _, _, ordens = cenario_ab
    rota = _aprovar(client, ordens[:1])
    proposta = f"{rota}/replanejamentos"
    resposta = client.post(proposta)
    assert resposta.status_code == 409
    assert "Não existem alterações" in resposta.json()["detail"]
    with TestClient(client.app) as sem_sessao:
        assert sem_sessao.post(proposta).status_code == 401
    _login(client, state.operator_email, state.password)
    assert client.post(proposta).status_code == 403
    detalhe = f"{proposta}/{ordens[0]}"
    assert client.post(f"{detalhe}/aprovar").status_code == 403
    assert client.delete(detalhe).status_code == 403
    assert _publicacao(client, rota)[0]["ordem_id"] == ordens[0]


def test_us23_codigo_da_maquina_nao_justifica_replanejamento(cenario_ab):
    client, state, _, _, ordens = cenario_ab
    maquina = _maquina_cenario(client)
    rota = _aprovar(client, ordens[:1])
    assert client.put(f"/api/maquinas/{maquina}", json={"codigo": "M01-NOVO", "nome": "Máquina M01"}).status_code == 200

    resposta = client.post(f"{rota}/replanejamentos")
    assert resposta.status_code == 409, resposta.text
    assert "Não existem alterações" in resposta.json()["detail"]
    assert _publicacao(client, rota)[0]["maquina_id"] == maquina
    with state.engine.connect() as db:
        assert db.scalar(text("SELECT count(*) FROM replanejamentos")) == 0


def test_us23_indisponibilidade_previa_cancelamento_e_publicacao(cenario_ab):
    client, state, a, b, ordens = cenario_ab
    original, alternativa = _maquina_alternativa(client, ordens)
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    rota = _aprovar(client, ordens)
    vigente = _publicacao(client, rota)
    assert client.patch(f"/api/maquinas/{original}/status", json={"ativo": False}).status_code == 200

    proposta, detalhe = _gerar(client, rota)
    assert {i["maquina_id"] for i in proposta["pendentes"]} == {alternativa}
    assert [i["ordem_id"] for i in proposta["pendentes"]] == [ordens[0], ordens[2], ordens[1]]
    assert sum(i["setup_minutos"] for i in proposta["pendentes"]) == 20
    assert _gerar(client, rota)[0]["id_replanejamento"] == proposta["id_replanejamento"]
    _login(client, state.operator_email, state.password)
    assert _publicacao(client, rota) == vigente
    _login(client, state.email, state.password)
    for _ in range(2):
        assert client.delete(detalhe).json()["status"] == "CANCELADO"
    assert client.post(f"{detalhe}/aprovar").status_code == 409
    assert _publicacao(client, rota) == vigente

    proposta, detalhe = _gerar(client, rota)
    assert client.put(
        f"/api/maquinas/{alternativa}", json={"codigo": "M02-NOVO", "nome": "Máquina alternativa"},
    ).status_code == 200
    for _ in range(2):
        confirmada = client.post(f"{detalhe}/aprovar")
        assert confirmada.status_code == 200, confirmada.text
        assert confirmada.json()["status"] == "APROVADO"
    assert client.delete(detalhe).status_code == 409
    assert "Não existem alterações" in client.post(f"{rota}/replanejamentos").json()["detail"]
    _login(client, state.operator_email, state.password)
    publicada = _publicacao(client, rota)
    assert [(i["ordem_id"], i["maquina_id"], i["posicao"]) for i in publicada] == [
        (i["ordem_id"], i["maquina_id"], i["posicao"]) for i in proposta["pendentes"]
    ]
    assert {i["status_ordem"] for i in publicada} == {"PENDENTE"}
    assert {i["codigo_maquina"] for i in publicada} == {"M02-NOVO"}
    inicio_desatualizado = client.post(f"{ORDENS}/{ordens[0]}/iniciar", json={
        "programacao": {"aprovacao_id": rota.split("/")[-1], "posicao": 1, "maquina_id": original},
    })
    assert inicio_desatualizado.status_code == 409
    assert _publicacao(client, rota) == publicada
    with state.engine.connect() as db:
        assert db.scalar(text("SELECT count(*) FROM itens_aprovacao_planejamento")) == len(ordens)
        assert set(db.scalars(text("SELECT status FROM replanejamentos"))) == {"APROVADO", "CANCELADO"}


def test_us23_interrupcao_preserva_execucao_conclusao_e_historico(cenario_ab):
    client, state, _, _, ordens = cenario_ab
    _, alternativa = _maquina_alternativa(client, ordens)
    rota = _aprovar(client, ordens)
    _login(client, state.operator_email, state.password)
    assert client.post(f"{ORDENS}/{ordens[0]}/iniciar").status_code == 200
    assert client.post(f"{ORDENS}/{ordens[0]}/finalizar").status_code == 200
    assert client.post(f"{ORDENS}/{ordens[1]}/iniciar").status_code == 200
    interrupcao = _post(client, f"{ORDENS}/{ordens[1]}/interrupcoes", {"motivo": "Manutenção na máquina"})
    tempo = client.patch(f"{ORDENS}/{ordens[1]}/tempo-real", json={"tempo_real_execucao_minutos": 12, "versao_tempo_real": 0})
    assert tempo.status_code == 200, tempo.text
    original = _publicacao(client, rota)
    _login(client, state.email, state.password)
    proposta, detalhe = _gerar(client, rota)
    assert any("Interrupção" in motivo for motivo in proposta["motivos"])
    assert {o["ordem_id"] for o in proposta["preservadas"]} == set(ordens[:2])
    assert [o["ordem_id"] for o in proposta["pendentes"]] == ordens[2:]
    assert proposta["pendentes"][0]["maquina_id"] == alternativa
    assert client.post(f"{detalhe}/aprovar").status_code == 200
    _login(client, state.operator_email, state.password)
    assert _publicacao(client, rota)[:2] == original[:2]
    assert client.get(f"{ORDENS}/{ordens[1]}/interrupcoes").json() == [interrupcao]


@pytest.mark.parametrize("proposta_legada", [False, True])
def test_us23_ordens_transferidas_ficam_depois_da_ordem_em_execucao(cenario_ab, proposta_legada):
    client, state, a, b, ordens = cenario_ab
    primeira, em_execucao, ultima = ordens
    origem, destino = _maquina_alternativa(client, ordens)
    _setup(client, b, a, 10)
    plano = _post(client, "/api/planejamentos", {
        "nome": "Transferência para máquina em execução",
        "ordens_ids": ordens,
        "maquinas_por_ordem": {primeira: origem, em_execucao: destino, ultima: origem},
    })
    aprovacao = _post(client, APROVACOES, {"origem": "manual", "origem_id": plano["id_planejamento"]})
    rota = f"{APROVACOES}/{aprovacao['id_aprovacao']}"
    with TestClient(client.app, client=("127.0.0.2", 50001)) as operador:
        _login(operador, state.operator_email, state.password)
        assert operador.post(f"{ORDENS}/{em_execucao}/iniciar").status_code == 200
        preservada = _publicacao(operador, rota)[1]
        assert preservada["posicao"] == 2 and preservada["status_ordem"] == "EM_EXECUCAO"
        assert client.patch(f"/api/maquinas/{origem}/status", json={"ativo": False}).status_code == 200

        proposta, detalhe = _gerar(client, rota)
        if proposta_legada:
            with state.engine.begin() as db:
                db.execute(text("""
                    UPDATE replanejamentos SET proposta =
                        jsonb_set(jsonb_set(proposta, '{pendentes,0,posicao}', '1'), '{pendentes,1,posicao}', '3')
                    WHERE id_replanejamento = :id
                """), {"id": proposta["id_replanejamento"]})
            assert client.post(f"{detalhe}/aprovar").status_code == 409
            assert [item["ordem_id"] for item in _publicacao(operador, rota)] == ordens
            nova, novo_detalhe = _gerar(client, rota)
            assert nova["id_replanejamento"] != proposta["id_replanejamento"]
            proposta, detalhe = nova, novo_detalhe

        assert [
            (item["ordem_id"], item["maquina_id"], item["posicao"], item["setup_minutos"])
            for item in proposta["pendentes"]
        ] == [(primeira, destino, 3, 10), (ultima, destino, 4, 0)]
        assert _publicacao(operador, rota)[1] == preservada
        assert client.post(f"{detalhe}/aprovar").status_code == 200
        publicada = operador.get(f"{rota}/itens", params={"maquina_id": destino})
        assert publicada.status_code == 200
        itens = publicada.json()["itens"]
        assert itens[0] == preservada
        assert [(i["ordem_id"], i["posicao"]) for i in itens] == [(em_execucao, 2), (primeira, 3), (ultima, 4)]


def test_us23_sem_pendentes(cenario_ab):
    client, state, _, _, ordens = cenario_ab
    rota = _aprovar(client, ordens[:1])
    _login(client, state.operator_email, state.password)
    assert client.post(f"{ORDENS}/{ordens[0]}/iniciar").status_code == 200
    _login(client, state.email, state.password)
    resposta = client.post(f"{rota}/replanejamentos")
    assert resposta.status_code == 409
    assert "Não existem ordens pendentes" in resposta.json()["detail"]


def test_us23_sem_maquina_compativel_mantem_publicacao(cenario_ab):
    client, _, _, _, ordens = cenario_ab
    rota = _aprovar(client, ordens[:1])
    vigente = _publicacao(client, rota)
    produto = client.get(f"{ORDENS}/{ordens[0]}").json()["produto_id"]
    assert client.put(f"/api/produtos/{produto}/maquinas", json={"maquinas_ids": []}).status_code == 200
    resposta = client.post(f"{rota}/replanejamentos")
    assert resposta.status_code == 422
    assert "não possui máquina compatível ativa" in resposta.json()["detail"]
    assert _publicacao(client, rota) == vigente


def test_us23_setups_atualizados_consideram_a_familia_em_execucao(cenario_ab):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    rota = _aprovar(client, ordens[:2])
    _login(client, state.operator_email, state.password)
    assert client.post(f"{ORDENS}/{ordens[0]}/iniciar").status_code == 200
    _login(client, state.email, state.password)
    assert "Não existem alterações" in client.post(f"{rota}/replanejamentos").json()["detail"]
    with state.engine.begin() as db:
        db.execute(text("UPDATE tempos_setup_familias SET tempo_setup_minutos=35 WHERE familia_origem_id=:a"), {"a": a})
    proposta, _ = _gerar(client, rota)
    assert any("Tempos de setup" in motivo for motivo in proposta["motivos"])
    assert proposta["pendentes"][0]["setup_minutos"] == 35


@pytest.mark.parametrize("caso", ["uma_maquina", "redistribuicao", "sem_inicio_viavel"])
def test_us23_exige_setup_da_familia_em_execucao_apenas_para_o_primeiro_item(cenario_ab, caso):
    client, state, a, b, ordens = cenario_ab
    c = _post(client, "/api/families", {"code": "C", "name": "Família C"})["id"]
    ordem_a, ordem_b, _ = ordens
    ordem_c = _ordem(client, "US23-C", c)["id_ordem"]
    assert client.put(f"{ORDENS}/{ordem_c}", json={
        "prazo": (date.today() + timedelta(days=2)).isoformat(),
        "prioridade": "Alta",
    }).status_code == 200
    maquina = _maquina_cenario(client)
    if caso == "redistribuicao":
        _maquina_alternativa(client, [ordem_b])
    if caso != "sem_inicio_viavel":
        _setup(client, a, b, 10)
    _setup(client, b, c, 15)
    _setup(client, c, b, 25)
    rota = _aprovar(client, [ordem_a, ordem_c, ordem_b])
    _login(client, state.operator_email, state.password)
    assert client.post(f"{ORDENS}/{ordem_a}/iniciar").status_code == 200
    _post(client, f"{ORDENS}/{ordem_a}/interrupcoes", {"motivo": "Parada temporária"})
    _login(client, state.email, state.password)

    resposta = client.post(f"{rota}/replanejamentos")
    if caso == "sem_inicio_viavel":
        assert resposta.status_code == 422, resposta.text
        assert "tempos de setup necessários" in resposta.json()["detail"]
    else:
        assert resposta.status_code == 200, resposta.text
        itens = resposta.json()["pendentes"]
        assert [(i["ordem_id"], i["maquina_id"], i["setup_minutos"]) for i in itens] == [
            (ordem_b, maquina, 10), (ordem_c, maquina, 15),
        ]


def test_us23_respeita_prazo_prioridade_e_duracao_atualizados(cenario_ab):
    client, state, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    rota = _aprovar(client, ordens)
    with state.engine.begin() as db:
        db.execute(text("""
            UPDATE ordens_producao SET prioridade='Alta', prazo=CURRENT_DATE+1,
                duracao_estimada_minutos=120 WHERE id_ordem=:id
        """), {"id": ordens[1]})
    proposta, detalhe = _gerar(client, rota)
    primeiro = proposta["pendentes"][0]
    assert primeiro["ordem_id"] == ordens[1]
    assert (primeiro["prioridade"], primeiro["duracao_estimada_minutos"]) == ("Alta", 120)
    with state.engine.begin() as db:
        db.execute(text("UPDATE ordens_producao SET duracao_estimada_minutos=121 WHERE id_ordem=:id"), {"id": ordens[1]})
    assert client.post(f"{detalhe}/aprovar").status_code == 409
    atualizada, _ = _gerar(client, rota)
    assert atualizada["id_replanejamento"] != proposta["id_replanejamento"]
    assert atualizada["pendentes"][0]["duracao_estimada_minutos"] == 121


def test_us23_publicacao_concorrente_mantem_contagem_e_pagina_coerentes(cenario_ab):
    client, state, _, _, ordens = cenario_ab
    original, alternativa = _maquina_alternativa(client, ordens[:1])
    rota = _aprovar(client, ordens[:1])
    assert client.patch(f"/api/maquinas/{original}/status", json={"ativo": False}).status_code == 200
    _, detalhe = _gerar(client, rota)
    contagem_lida, publicado = Event(), Event()

    def aguardar_publicacao(conn, cursor, sql, params, context, executemany):
        if "count(*)" in sql.lower() and "FROM itens_aprovacao_planejamento" in sql and "maquina_id =" in sql:
            contagem_lida.set()
            assert publicado.wait(15), "O replanejamento não foi publicado a tempo."

    with TestClient(client.app, client=("127.0.0.2", 50001)) as operador, ThreadPoolExecutor(max_workers=1) as pool:
        _login(operador, state.operator_email, state.password)
        event.listen(state.engine, "after_cursor_execute", aguardar_publicacao)
        try:
            leitura = pool.submit(operador.get, f"{rota}/itens", params={"maquina_id": original})
            try:
                assert contagem_lida.wait(10), "A consulta não executou a contagem."
                assert client.post(f"{detalhe}/aprovar").status_code == 200
            finally:
                publicado.set()
            resposta = leitura.result(timeout=15)
        finally:
            event.remove(state.engine, "after_cursor_execute", aguardar_publicacao)

        assert resposta.status_code == 200
        antes = resposta.json()
        assert antes["total"] == antes["total_paginas"] == 1
        assert [i["maquina_id"] for i in antes["itens"]] == [original]
        depois = operador.get(f"{rota}/itens", params={"maquina_id": alternativa}).json()
        assert depois["total"] == depois["total_paginas"] == 1
        assert [i["maquina_id"] for i in depois["itens"]] == [alternativa]
        excedente = operador.get(f"{rota}/itens", params={"maquina_id": alternativa, "pagina": 2}).json()
        assert excedente["total"] == excedente["total_paginas"] == 1
        assert excedente["itens"] == []


def test_us23_inicio_e_aprovacao_concorrentes_preservam_a_ordem(cenario_ab):
    client, state, _, _, ordens = cenario_ab
    original, alternativa = _maquina_alternativa(client, ordens[:1])
    rota = _aprovar(client, ordens[:1])
    assert client.patch(f"/api/maquinas/{original}/status", json={"ativo": False}).status_code == 200
    _, detalhe = _gerar(client, rota)
    com_programacao_anterior = {
        "programacao": {"aprovacao_id": rota.split("/")[-1], "posicao": 1, "maquina_id": original},
    }
    barreira = Barrier(2, timeout=10)
    with TestClient(client.app, client=("127.0.0.2", 50001)) as operador, ThreadPoolExecutor(max_workers=2) as pool:
        _login(operador, state.operator_email, state.password)

        def executar():
            barreira.wait()
            return operador.post(f"{ORDENS}/{ordens[0]}/iniciar", json=com_programacao_anterior)

        def publicar():
            barreira.wait()
            return client.post(f"{detalhe}/aprovar")

        inicio = pool.submit(executar)
        aprovacao = pool.submit(publicar)
        resultado = (inicio.result().status_code, aprovacao.result().status_code)
        publicada = _publicacao(operador, rota)[0]

    assert resultado in {(200, 409), (409, 200)}
    if resultado[0] == 200:
        assert (publicada["status_ordem"], publicada["maquina_id"]) == ("EM_EXECUCAO", original)
    else:
        assert (publicada["status_ordem"], publicada["maquina_id"]) == ("PENDENTE", alternativa)
