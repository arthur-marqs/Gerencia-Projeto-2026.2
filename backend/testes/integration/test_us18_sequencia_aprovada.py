"""US18: consulta real da publicação da US17, sem alterar a sequência aprovada."""
from uuid import uuid4

import pytest
from sqlalchemy import text

from testes.integration.test_us13_sequencia_sugerida import _login, _post, cenario_ab

APROVACOES = "/api/planejamentos/aprovacoes"
RESUMOS = f"{APROVACOES}/resumos"


def publicar(seeded_auth, quantidade=101, sufixo="A"):
    from app.models.ordem_producao import OrdemProducao
    from app.models.produto import Produto

    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.email, state.password)
    with state.engine.begin() as db:
        produto = db.execute(Produto.__table__.insert().values(
            codigo=f"PROD-{sufixo}", nome="Produto US18", unidade="UN",
        ).returning(Produto.id_produto)).scalar_one()
        # Códigos decrescentes: ordenar alfabeticamente daria a execução errada.
        ordens = [dict(id_ordem=uuid4(), codigo=f"{sufixo}-{quantidade - i:03}",
                       produto_id=produto, quantidade=10, criado_por=state.user_id)
                  for i in range(quantidade)]
        db.execute(OrdemProducao.__table__.insert(), ordens)
    ids = [str(ordem["id_ordem"]) for ordem in ordens]
    plano = _post(client, "/api/planejamentos", {"nome": f"Plano {sufixo}", "ordens_ids": ids})
    aprovado = _post(client, APROVACOES, {"origem": "manual", "origem_id": plano["id_planejamento"]})
    return aprovado, ordens


def perfil_consulta(state, codigo):
    with state.engine.begin() as db:
        db.execute(text("DELETE FROM usuario_perfil WHERE id_usuario = :id"), {"id": state.operator_user_id})
        db.execute(text("""
            INSERT INTO usuario_perfil (id_usuario, id_perfil)
            SELECT :id, id_perfil FROM perfis WHERE codigo = :codigo
        """), {"id": state.operator_user_id, "codigo": codigo})


@pytest.mark.parametrize("perfil", ["OPERADOR", "PLANEJADOR"])
def test_consulta_aprovada_com_status_atual_e_ordem_original(seeded_auth, perfil):
    client, state = seeded_auth.client, seeded_auth.state
    aprovada, ordens = publicar(seeded_auth, 3)
    rota = f"{APROVACOES}/{aprovada['id_aprovacao']}/itens"
    with state.engine.begin() as db:
        db.execute(text("UPDATE ordens_producao SET status = 'EM_EXECUCAO' WHERE id_ordem = :id"),
                   {"id": ordens[0]["id_ordem"]})
        db.execute(text("UPDATE ordens_producao SET status = 'CONCLUIDA' WHERE id_ordem = :id"),
                   {"id": ordens[1]["id_ordem"]})
    perfil_consulta(state, perfil)
    _login(client, state.operator_email, state.password)
    resposta = client.get(rota)
    assert resposta.status_code == 200, resposta.text
    dados = resposta.json()
    assert [item["ordem_id"] for item in dados["itens"]] == [str(ordem["id_ordem"]) for ordem in ordens]
    assert [item["posicao"] for item in dados["itens"]] == [1, 2, 3]
    assert [item["status_ordem"] for item in dados["itens"]] == ["EM_EXECUCAO", "CONCLUIDA", "PENDENTE"]
    assert all(item["codigo_maquina"] is None for item in dados["itens"])
    with state.engine.begin() as db:
        db.execute(text("UPDATE ordens_producao SET status = 'CONCLUIDA' WHERE id_ordem = :id"),
                   {"id": ordens[0]["id_ordem"]})
    assert client.get(rota).json()["itens"][0]["status_ordem"] == "CONCLUIDA"
    resumos = client.get(RESUMOS).json()
    assert resumos["total"] == 1 and resumos["itens"][0]["total_ordens"] == 3
    assert "itens" not in resumos["itens"][0]  # Nenhuma coleção integral na seleção inicial.
    assert client.get(APROVACOES).json() == [aprovada]  # A consulta não altera a publicação.
    if perfil != "PLANEJADOR":
        assert client.get(f"{APROVACOES}/candidatos").status_code == 403
        assert client.post(APROVACOES, json={}).status_code == 403


@pytest.mark.parametrize("quantidade", [49, 50, 51, 101])
def test_pagina_no_banco_sem_perder_repetir_ou_reordenar_ordens(seeded_auth, quantidade):
    client, state = seeded_auth.client, seeded_auth.state
    aprovada, ordens = publicar(seeded_auth, quantidade)
    _login(client, state.operator_email, state.password)
    rota = f"{APROVACOES}/{aprovada['id_aprovacao']}/itens"
    paginas = (quantidade + 49) // 50
    recebidas = []
    for pagina in range(1, paginas + 1):
        resposta = client.get(rota, params={"pagina": pagina})
        assert resposta.status_code == 200, resposta.text
        dados = resposta.json()
        assert (dados["pagina"], dados["tamanho_pagina"], dados["total"], dados["total_paginas"]) == (
            pagina, 50, quantidade, paginas,
        )
        assert 1 <= len(dados["itens"]) <= 50
        recebidas.extend(dados["itens"])
    assert [item["ordem_id"] for item in recebidas] == [str(ordem["id_ordem"]) for ordem in ordens]
    assert [item["posicao"] for item in recebidas] == list(range(1, quantidade + 1))
    assert client.get(rota, params={"pagina": paginas + 1}).json()["itens"] == []
    curta = client.get(rota, params={"pagina": 2, "tamanho_pagina": 7}).json()
    assert [item["posicao"] for item in curta["itens"]] == list(range(8, 15))


@pytest.mark.parametrize("parametros", [
    {"pagina": 0}, {"pagina": -1}, {"pagina": "abc"},
    {"tamanho_pagina": 0}, {"tamanho_pagina": -1}, {"tamanho_pagina": 51},
])
def test_valida_paginacao_das_duas_consultas(seeded_auth, parametros):
    client, state = seeded_auth.client, seeded_auth.state
    _login(client, state.operator_email, state.password)
    assert client.get(RESUMOS, params=parametros).status_code == 422
    assert client.get(f"{APROVACOES}/{uuid4()}/itens", params=parametros).status_code == 422


def test_informa_ausencia_e_nao_expoe_planejamento_nao_aprovado(seeded_auth):
    from app.models.planejamento import Planejamento

    client, state = seeded_auth.client, seeded_auth.state
    with state.engine.begin() as db:
        nao_aprovado = db.execute(Planejamento.__table__.insert().values(
            nome="Ainda não aprovado", criado_por=state.user_id,
        ).returning(Planejamento.id_planejamento)).scalar_one()
    _login(client, state.operator_email, state.password)
    resposta = client.get(RESUMOS)
    assert resposta.status_code == 200
    assert resposta.json() == {"pagina": 1, "tamanho_pagina": 50, "total": 0, "total_paginas": 0, "itens": []}
    assert client.get(f"{APROVACOES}/{uuid4()}/itens").status_code == 404
    assert client.get(f"{APROVACOES}/{nao_aprovado}/itens").status_code == 404


def test_consulta_sugestao_publicada_com_maquina_e_posicoes(cenario_ab):
    client, state, _, _, (op01, _, op03) = cenario_ab
    sugestao = _post(client, "/api/planejamentos/sugestoes", {"ordens_ids": [op03, op01]})
    aprovada = _post(client, APROVACOES, {"origem": "sugerida", "origem_id": sugestao["id_sugestao"]})
    _login(client, state.operator_email, state.password)
    resumo = client.get(RESUMOS).json()["itens"][0]
    assert resumo["origem"] == "sugerida" and resumo["id_aprovacao"] == aprovada["id_aprovacao"]
    itens = client.get(f"{APROVACOES}/{aprovada['id_aprovacao']}/itens").json()["itens"]
    assert [item["ordem_id"] for item in itens] == [op03, op01]
    assert [item["status_ordem"] for item in itens] == ["PENDENTE", "PENDENTE"]
    assert [item["codigo_maquina"] for item in itens] == ["M01", "M01"]


def test_paginacao_dos_resumos_e_consultas_independentes(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    primeira, _ = publicar(seeded_auth, 2, "A")
    segunda, _ = publicar(seeded_auth, 3, "B")
    _login(client, state.operator_email, state.password)
    paginas = [client.get(RESUMOS, params={"pagina": p, "tamanho_pagina": 1}).json() for p in (1, 2)]
    assert [p["itens"][0]["id_aprovacao"] for p in paginas] == [segunda["id_aprovacao"], primeira["id_aprovacao"]]
    for aprovada, quantidade in ((primeira, 2), (segunda, 3)):
        dados = client.get(f"{APROVACOES}/{aprovada['id_aprovacao']}/itens").json()
        assert dados["total"] == quantidade
        assert [i["ordem_id"] for i in dados["itens"]] == [i["ordem_id"] for i in aprovada["itens"]]


@pytest.mark.parametrize("perfil", [None, "ADMINISTRADOR"])
def test_bloqueia_consulta_sem_sessao_ou_sem_perfil_autorizado(seeded_auth, perfil):
    client, state = seeded_auth.client, seeded_auth.state
    if perfil:
        perfil_consulta(state, perfil)
        _login(client, state.operator_email, state.password)
    for rota in (RESUMOS, f"{APROVACOES}/{uuid4()}/itens"):
        assert client.get(rota).status_code == (403 if perfil else 401)


def test_administrador_nao_pode_cadastrar_perfil_supervisor_inexistente(seeded_auth):
    client, state = seeded_auth.client, seeded_auth.state
    perfil_consulta(state, "ADMINISTRADOR")
    _login(client, state.operator_email, state.password)
    resposta = client.post("/api/usuarios", json={
        "nome": "Perfil inválido US18", "email": "perfil.invalido.us18@example.com",
        "senha": state.password, "perfis": ["SUPERVISOR"],
    })
    assert resposta.status_code == 422
    assert not any(u["email"] == "perfil.invalido.us18@example.com" for u in client.get("/api/usuarios").json())


def test_instalacao_possui_apenas_os_tres_perfis_definidos(auth_state):
    with auth_state.engine.connect() as db:
        assert set(db.scalars(text("SELECT codigo FROM perfis"))) == {"ADMINISTRADOR", "PLANEJADOR", "OPERADOR"}


def test_migration_converte_vinculos_legados_sem_perder_outros_perfis(auth_state):
    from importlib import import_module
    from unittest.mock import patch
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    revisao = import_module("migrations.versions.18c2a70e6f94_unifica_supervisao_no_operador")
    with auth_state.engine.begin() as db:
        db.execute(text("INSERT INTO perfis (codigo, nome) VALUES ('SUPERVISOR', 'Perfil legado US18')"))
        # Um usuário já é Operador; outro acumula Planejador e o vínculo legado.
        db.execute(text("""
            INSERT INTO usuario_perfil (id_usuario, id_perfil)
            SELECT usuarios.id_usuario, perfis.id_perfil FROM usuarios CROSS JOIN perfis
            WHERE perfis.codigo = 'SUPERVISOR'
        """))
        with patch.object(revisao, "op", Operations(MigrationContext.configure(db))):
            revisao.upgrade()
            revisao.upgrade()  # Repetir não duplica nem remove vínculos válidos.
        assert set(db.scalars(text("SELECT codigo FROM perfis"))) == {"ADMINISTRADOR", "PLANEJADOR", "OPERADOR"}
        perfis_planejador = set(db.scalars(text("""
            SELECT codigo FROM perfis JOIN usuario_perfil USING (id_perfil)
            WHERE id_usuario = :id
        """), {"id": auth_state.user_id}))
        assert perfis_planejador == {"PLANEJADOR", "OPERADOR"}
        assert db.scalar(text("SELECT count(*) FROM usuario_perfil WHERE id_usuario = :id"),
                         {"id": auth_state.operator_user_id}) == 1
