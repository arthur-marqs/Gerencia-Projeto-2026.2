"""Indicadores globais e filtros paginados da execução."""
from uuid import uuid4

from sqlalchemy import text

from testes.integration.test_us18_sequencia_aprovada import APROVACOES, publicar, perfil_consulta
from testes.integration.test_us13_sequencia_sugerida import _login, _post, cenario_ab


def test_indicadores_contam_todo_plano_e_filtro_preserva_posicoes(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    aprovada, ordens = publicar(seeded_auth, 55)
    base = f"{APROVACOES}/{aprovada['id_aprovacao']}"
    with state.engine.begin() as db:
        db.execute(text("UPDATE ordens_producao SET status = 'EM_EXECUCAO' WHERE id_ordem = :id"), {"id": ordens[50]["id_ordem"]})
        db.execute(text("UPDATE ordens_producao SET status = 'CONCLUIDA' WHERE id_ordem = :id"), {"id": ordens[54]["id_ordem"]})
    _login(client, state.operator_email, state.password)
    resposta = client.get(f"{base}/indicadores")
    assert resposta.status_code == 200, resposta.text
    dados = resposta.json()
    assert dados["total"] == 55
    assert dados["estados"] == {"PENDENTE": 53, "EM_EXECUCAO": 1, "CONCLUIDA": 1}
    assert dados["maquinas"] == [{"maquina_id": None, "codigo": None, "nome": None, "total": 55}]
    filtrado = client.get(f"{base}/itens", params={"status_ordem": "CONCLUIDA", "sem_maquina": True}).json()
    assert filtrado["total"] == 1
    assert filtrado["itens"][0]["posicao"] == 55
    assert filtrado["itens"][0]["nome_produto"] == "Produto US18"
    assert filtrado["itens"][0]["nome_maquina"] is None
    assert client.get(f"{base}/itens", params={"maquina_id": str(uuid4()), "sem_maquina": True}).status_code == 422


def test_filtro_maquina_e_detalhes_aprovados(cenario_ab):
    client, state, _, _, (op01, _, op03) = cenario_ab
    sugestao = _post(client, "/api/planejamentos/sugestoes", {"ordens_ids": [op03, op01]})
    aprovada = _post(client, APROVACOES, {"origem": "sugerida", "origem_id": sugestao["id_sugestao"]})
    base = f"{APROVACOES}/{aprovada['id_aprovacao']}"
    _login(client, state.operator_email, state.password)
    dados = client.get(f"{base}/indicadores").json()
    assert dados["total"] == 2
    maquina = dados["maquinas"][0]
    assert maquina["codigo"] == "M01" and maquina["total"] == 2
    itens = client.get(f"{base}/itens", params={"maquina_id": maquina["maquina_id"]}).json()["itens"]
    assert [i["ordem_id"] for i in itens] == [op03, op01]
    assert all(i["nome_produto"] and i["nome_maquina"] and i["unidade"] for i in itens)
    assert client.get(f"{base}/itens", params={"sem_maquina": True}).json()["total"] == 0


def test_indicadores_respeitam_perfil_e_aprovacao_existente(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    aprovada, _ = publicar(seeded_auth, 2)
    base = f"{APROVACOES}/{aprovada['id_aprovacao']}/indicadores"
    perfil_consulta(state, "ADMINISTRADOR")
    _login(client, state.operator_email, state.password)
    assert client.get(base).status_code == 403
    perfil_consulta(state, "OPERADOR")
    _login(client, state.operator_email, state.password)
    assert client.get(base).status_code == 200
    assert client.get(f"{APROVACOES}/{uuid4()}/indicadores").status_code == 404
