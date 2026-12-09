"""Guardas de desempenho e conteúdo. O aceite de latência é executado com k6."""
from collections import Counter
from uuid import uuid4

import pytest
from sqlalchemy import event
from sqlalchemy.orm import Session

from testes.integration.test_us13_sequencia_sugerida import _login
from testes.integration.test_us18_sequencia_aprovada import APROVACOES, publicar


@pytest.mark.parametrize("filtros", [{}, {"status_ordem": "PENDENTE", "sem_maquina": True}])
def test_massa_10000_pagina_50_sem_n_mais_um_ou_sequenciamento(seeded_auth, monkeypatch, filtros):
    from app.models.ordem_producao import OrdemProducao
    from app.services import sequenciamento, sequenciamento_maquinas

    def proibido(*args, **kwargs):
        raise AssertionError("Uma consulta não deve executar o algoritmo de sequenciamento.")

    client, state = seeded_auth.client, seeded_auth.state
    aprovada, ordens = publicar(seeded_auth, 500)
    with state.engine.begin() as db:
        db.execute(OrdemProducao.__table__.insert(), [
            dict(id_ordem=uuid4(), codigo=f"D08-EXTRA-{i}", produto_id=ordens[0]["produto_id"],
                 quantidade=10, criado_por=state.user_id)
            for i in range(9500)
        ])
    _login(client, state.operator_email, state.password)
    monkeypatch.setattr(sequenciamento, "sugerir_sequencia", proibido)
    monkeypatch.setattr(sequenciamento_maquinas, "sugerir_sequencia_por_maquina", proibido)
    consultas, carregadas = [], Counter()

    def registrar_sql(conn, cursor, statement, parameters, context, executemany):
        consultas.append(statement)

    def registrar_objeto(session, instance):
        carregadas[type(instance).__name__] += 1

    event.listen(state.engine, "before_cursor_execute", registrar_sql)
    event.listen(Session, "loaded_as_persistent", registrar_objeto)
    recebidas = []
    try:
        for pagina in range(1, 11):
            consultas.clear()
            carregadas.clear()
            resposta = client.get(f"{APROVACOES}/{aprovada['id_aprovacao']}/itens", params={"pagina": pagina, **filtros})
            assert resposta.status_code == 200, resposta.text
            dados = resposta.json()
            assert (dados["total"], dados["total_paginas"], dados["tamanho_pagina"]) == (500, 10, 50)
            assert len(dados["itens"]) == 50
            recebidas.extend(dados["itens"])
            # Duas consultas de autenticação/perfil e três consultas de leitura.
            assert len(consultas) <= 5
            assert all(sql.lstrip().upper().startswith("SELECT") for sql in consultas)
            assert carregadas["ItemAprovacaoPlanejamento"] == 50
            assert carregadas["OrdemProducao"] == 50
            assert carregadas["Produto"] == 1
            assert carregadas["Planejamento"] == carregadas["AprovacaoPlanejamento"] == 0
    finally:
        event.remove(state.engine, "before_cursor_execute", registrar_sql)
        event.remove(Session, "loaded_as_persistent", registrar_objeto)
    assert [item["ordem_id"] for item in recebidas] == [str(o["id_ordem"]) for o in ordens]
    assert [item["codigo_ordem"] for item in recebidas] == [o["codigo"] for o in ordens]
    assert [item["posicao"] for item in recebidas] == list(range(1, 501))
    assert all(item["status_ordem"] == "PENDENTE" for item in recebidas)
    assert all(item["codigo_produto"] == "PROD-A" and item["nome_produto"] == "Produto US18"
               and item["unidade"] == "UN" and item["quantidade"] == "10.000" for item in recebidas)
    assert all(item["tempo_real_execucao_minutos"] is None and item["versao_tempo_real"] == 0
               for item in recebidas)


def test_100_consultas_sem_planejamento_preservam_contrato(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.operator_email, state.password)
    rota = f"{APROVACOES}/{uuid4()}/itens?pagina=1&tamanho_pagina=50"
    for _ in range(100):
        resposta = client.get(rota)
        assert resposta.status_code == 404
        assert resposta.json() == {"detail": "Planejamento aprovado não encontrado."}
