from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from fastapi.testclient import TestClient
from sqlalchemy import text

from testes.integration.test_melhorias_gestao_planejamento import _plano
from testes.integration.test_us13_sequencia_sugerida import (
    _login, _maquina_cenario, _post, _setup, cenario_ab,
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
