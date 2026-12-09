from uuid import uuid4
from datetime import date, timedelta

from sqlalchemy import text

from testes.integration.test_us13_sequencia_sugerida import (
    SUGESTOES, _maquina_cenario, _post, _setup, cenario_ab,
)

PLANOS = "/api/planejamentos"


def test_maquinas_manuais_persistem_e_sao_publicadas(cenario_ab):
    client, state, _, _, ordens = cenario_ab
    maquina = _maquina_cenario(client)
    dados = {"nome": "Manual", "ordens_ids": ordens, "maquinas_por_ordem": dict.fromkeys(ordens, maquina)}
    plano = _post(client, PLANOS, dados)
    rota = f"{PLANOS}/{plano['id_planejamento']}"
    assert client.get(rota).json() == plano
    assert all(i["maquina_id"] == maquina for i in plano["itens"])
    with state.engine.connect() as conn:
        assert conn.scalar(text("SELECT count(*) FROM itens_planejamento WHERE maquina_id = :id"), {"id": maquina}) == 3
    # Clients that omit assignments cannot erase a configured plan.
    assert client.put(rota, json={"nome": "Manual", "ordens_ids": ordens}).status_code == 422
    dados["ordens_ids"] = list(reversed(ordens))
    alterado = client.put(rota, json=dados)
    assert alterado.status_code == 200, alterado.text
    assert [i["ordem_id"] for i in alterado.json()["itens"]] == dados["ordens_ids"]
    aprovado = _post(client, f"{PLANOS}/aprovacoes", {"origem": "manual", "origem_id": plano["id_planejamento"]})
    assert all(i["maquina_id"] == maquina for i in aprovado["itens"])
    assert client.put(rota, json=dados).status_code == 409


def test_rejeita_maquina_incompativel_e_atribuicao_incompleta(cenario_ab):
    client, _, _, _, ordens = cenario_ab
    maquina = _maquina_cenario(client)
    outra = _post(client, "/api/maquinas", {"codigo": "M02", "nome": "Máquina M02"})["id_maquina"]
    dados = {"nome": "Manual", "ordens_ids": ordens}
    for atribuicoes in ({ordens[0]: maquina}, dict.fromkeys(ordens, outra), dict.fromkeys(ordens, str(uuid4()))):
        resposta = client.post(PLANOS, json={**dados, "maquinas_por_ordem": atribuicoes})
        assert resposta.status_code == 422, resposta.text
    assert client.get(PLANOS).json() == []


def test_compara_usando_maquinas_manuais_de_verdade(cenario_ab):
    client, _, a, b, ordens = cenario_ab
    _setup(client, a, b, 20)
    _setup(client, b, a, 30)
    m1 = _maquina_cenario(client)
    m2 = _post(client, "/api/maquinas", {"codigo": "M02", "nome": "Máquina M02"})["id_maquina"]
    # A segunda ordem pode usar outra máquina. O algoritmo escolhe M02,
    # enquanto o planejador escolhe M01 para todas, gerando A→B→A.
    produto = client.get(f"/api/ordens-producao/{ordens[1]}").json()["produto_id"]
    assert client.put(f"/api/produtos/{produto}/maquinas", json={"maquinas_ids": [m1, m2]}).status_code == 200
    plano = _post(client, PLANOS, {"nome": "Manual", "ordens_ids": ordens, "maquinas_por_ordem": dict.fromkeys(ordens, m1)})
    sugestao = _post(client, SUGESTOES, {"ordens_ids": ordens, "planejamento_id": plano["id_planejamento"]})
    assert sugestao["tempo_setup_total_minutos"] == 0
    resposta = client.get(f"{PLANOS}/{plano['id_planejamento']}/comparacao")
    assert resposta.status_code == 200, resposta.text
    assert resposta.json()["setup"] == {"manual_minutos": 50, "sugerido_minutos": 0, "diferenca_minutos": -50, "referencia": "atual"}
    assert resposta.json()["indicadores"] is None  # fixture legado sem prazo/duração
    for ordem in ordens:
        rota = f"/api/ordens-producao/{ordem}"
        assert client.put(rota, json={"prazo": (date.today() + timedelta(days=10)).isoformat(), "prioridade": "Média"}).status_code == 200
        assert client.patch(f"{rota}/duracao-estimada", json={"duracao_estimada_minutos": 60}).status_code == 200
    _post(client, SUGESTOES, {"ordens_ids": ordens, "planejamento_id": plano["id_planejamento"]})
    resposta = client.get(f"{PLANOS}/{plano['id_planejamento']}/comparacao")
    assert resposta.status_code == 200, resposta.text
    indicadores = resposta.json()["indicadores"]
    assert indicadores is not None
    manual, sugerida = indicadores["manual"], indicadores["sugerida"]
    assert manual["fabricacao_minutos"] == sugerida["fabricacao_minutos"]
    assert manual["conclusao_minutos"] == manual["fabricacao_minutos"] + 50
    assert sugerida["conclusao_minutos"] == max(m["carga_minutos"] for m in sugerida["maquinas"])
    assert len(manual["maquinas"]) == 1
    assert len(sugerida["maquinas"]) == 2
    assert sugerida["conclusao_minutos"] < manual["conclusao_minutos"]



def test_maquina_inativada_impede_aprovacao_manual(cenario_ab):
    client, _, _, _, ordens = cenario_ab
    maquina = _maquina_cenario(client)
    plano = _post(client, PLANOS, {"nome": "Manual", "ordens_ids": ordens, "maquinas_por_ordem": dict.fromkeys(ordens, maquina)})
    assert client.patch(f"/api/maquinas/{maquina}/status", json={"ativo": False}).status_code == 200
    resposta = client.post(f"{PLANOS}/aprovacoes", json={"origem": "manual", "origem_id": plano["id_planejamento"]})
    assert resposta.status_code == 409, resposta.text
    assert client.get(f"{PLANOS}/aprovacoes").json() == []
