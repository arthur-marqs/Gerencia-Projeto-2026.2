"""SC-60: concorrência real em PostgreSQL, com duas identidades e sessões."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from decimal import Decimal
import json
from threading import Barrier, Event, Lock
from time import monotonic, sleep

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, text

from testes.integration.test_us13_sequencia_sugerida import _login
from testes.integration.test_us18_sequencia_aprovada import APROVACOES, publicar


OPERACOES = ("iniciar", "finalizar", "interrupcoes", "tempo-real")
CONFLITOS = {
    "iniciar": "A ordem já foi iniciada ou concluída e não pode ser iniciada novamente. Atualize a consulta antes de tentar novamente.",
    "finalizar": "A ordem nao esta em execucao e nao pode ser finalizada. Atualize a consulta antes de tentar novamente.",
    "interrupcoes": "A ordem de produção não está em execução. Atualize a consulta antes de tentar novamente.",
    "tempo-real": "O tempo real foi alterado. Atualize a consulta antes de tentar novamente.",
}


@pytest.fixture
def driver03(seeded_auth):
    state, a = seeded_auth.state, seeded_auth.client
    aprovada, ordens = publicar(seeded_auth, quantidade=1, sufixo="DRIVER03")
    ordem_id = ordens[0]["id_ordem"]
    email_b = "driver03.operador.b@example.com"
    # Copia somente o hash do usuário fictício da fixture, sem expô-lo nos logs.
    with state.engine.begin() as db:
        id_b = db.execute(text("""
            INSERT INTO usuarios (nome, email, senha_hash, ativo)
            SELECT 'Operador B Driver03', :email, senha_hash, TRUE
            FROM usuarios WHERE id_usuario = :id
            RETURNING id_usuario
        """), {"email": email_b, "id": state.operator_user_id}).scalar_one()
        db.execute(text("""
            INSERT INTO usuario_perfil (id_usuario, id_perfil)
            SELECT :id, id_perfil FROM perfis WHERE codigo = 'OPERADOR'
        """), {"id": id_b})
    assert id_b != state.operator_user_id
    _login(a, state.operator_email, state.password)
    with TestClient(state.app, client=("192.0.2.11", 50001),
                    headers={"Origin": "http://localhost:5173"}) as b:
        _login(b, email_b, state.password)
        token_a, token_b = (c.cookies.get("setupflow_session") for c in (a, b))
        assert token_a and token_b and token_a != token_b
        yield state, a, b, ordem_id, f"{APROVACOES}/{aprovada['id_aprovacao']}/itens"


def _data(valor):
    return datetime.fromisoformat(valor.replace("Z", "+00:00")) if valor else None


def _decimal(valor):
    return Decimal(str(valor)) if valor is not None else None


def _snapshot(state, ordem_id):
    with state.engine.connect() as db:
        ordem = dict(db.execute(text("""
            SELECT status, iniciado_em, concluido_em, tempo_real_execucao_minutos, versao_tempo_real
            FROM ordens_producao WHERE id_ordem = :id
        """), {"id": ordem_id}).mappings().one())
        historico = {str(row["id_interrupcao"]): {"motivo": row["motivo"], "registrado_em": row["registrado_em"]}
                     for row in db.execute(text("""
            SELECT id_interrupcao, motivo, registrado_em FROM interrupcoes_producao
            WHERE ordem_id = :id
        """), {"id": ordem_id}).mappings()}
    return ordem, historico


def _rota(ordem_id):
    return f"/api/ordens-producao/{ordem_id}"


def _enviar(client, rota, operacao, payload=None):
    metodo = "PATCH" if operacao == "tempo-real" else "POST"
    return client.request(metodo, f"{rota}/{operacao}", **({"json": payload} if payload is not None else {}))


def _preparar(cenario, operacao, rodada):
    state, a, _, ordem_id, _ = cenario
    rota = _rota(ordem_id)
    if operacao != "iniciar":
        r = _enviar(a, rota, "iniciar")
        assert r.status_code == 200, r.text
        r = _enviar(a, rota, "interrupcoes", {"motivo": "Interrupção anterior"})
        assert r.status_code == 201, r.text
        # Verifica também a preservação de um tempo já registrado, quando aplicável.
        if operacao != "tempo-real" or rodada % 2 == 0:
            r = _enviar(a, rota, "tempo-real", {"tempo_real_execucao_minutos": "90.125", "versao_tempo_real": 0})
            assert r.status_code == 200, r.text
        if operacao == "tempo-real" and rodada in (4, 5):
            r = _enviar(a, rota, "finalizar")
            assert r.status_code == 200, r.text
    return _snapshot(state, ordem_id)


def _payloads(operacao, versao):
    if operacao == "interrupcoes":
        return ({"motivo": "Interrupção A"}, {"motivo": "Interrupção B"})
    if operacao == "tempo-real":
        return tuple({"tempo_real_execucao_minutos": v, "versao_tempo_real": versao}
                     for v in ("100.125", "120.375"))
    return None, None


def _disparar(cenario, operacao, payloads):
    state, a, b, ordem_id, _ = cenario
    barreira = Barrier(2, timeout=20)
    mutex = Lock()
    conexoes = []
    rota = _rota(ordem_id)

    def sincronizar(conn, cursor, statement, parameters, context, executemany):
        sql = " ".join(statement.lower().split())
        if operacao in ("interrupcoes", "finalizar"):
            bloqueio = "for share" if operacao == "interrupcoes" else "for update"
            alvo = sql.startswith("select ") and "from ordens_producao" in sql and bloqueio in sql
        else:
            campo = {"iniciar": "iniciado_em", "tempo-real": "versao_tempo_real"}[operacao]
            alvo = sql.startswith("update ordens_producao set ") and campo in sql
        if alvo:
            with mutex:
                conexoes.append(id(conn.connection.dbapi_connection))
            # Ambas as requisições devem chegar ao SQL crítico antes de prosseguir.
            barreira.wait()

    event.listen(state.engine, "before_cursor_execute", sincronizar)
    try:
        with ThreadPoolExecutor(max_workers=2) as executor:
            futuros = [executor.submit(_enviar, c, rota, operacao, p) for c, p in zip((a, b), payloads)]
            respostas = [f.result(timeout=45) for f in futuros]
    finally:
        event.remove(state.engine, "before_cursor_execute", sincronizar)
    assert len(conexoes) == 2 and len(set(conexoes)) == 2, "Duas conexões independentes devem chegar à barreira SQL."
    return respostas


def _registrar(operacao, rodada, concorrente, antes, depois, respostas):
    # Apenas dados fictícios de produção; nenhum token, senha ou URL de banco.
    print("DRIVER03 " + json.dumps({
        "operacao": operacao, "rodada": rodada, "concorrente": concorrente,
        "antes": antes, "depois": depois,
        "respostas": [{"operador": chr(65 + i), "http": r.status_code, "corpo": r.json()}
                       for i, r in enumerate(respostas)],
    }, ensure_ascii=True, default=str))


def _verificar(cenario, operacao, antes, depois, respostas, payloads):
    _, a, _, ordem_id, consulta = cenario
    original, historico_original = antes
    atual, historico = depois
    concorrente = len(respostas) == 2
    codigos = [r.status_code for r in respostas]
    if operacao == "interrupcoes":
        assert codigos == [201] * len(respostas), [r.text for r in respostas]
        assert atual == original
        assert len(historico) == len(historico_original) + len(respostas)
        for r, p in zip(respostas, payloads):
            dado = r.json()
            assert dado["ordem_id"] == str(ordem_id)
            assert dado["motivo"] == p["motivo"]
            assert dado["id_interrupcao"] not in historico_original
            assert historico[dado["id_interrupcao"]] == {
                "motivo": p["motivo"], "registrado_em": _data(dado["registrado_em"])}
        assert len({r.json()["id_interrupcao"] for r in respostas}) == len(respostas)
    else:
        assert sorted(codigos) == ([200, 409] if concorrente else [200]), [r.text for r in respostas]
        vencedor = codigos.index(200)
        dado = respostas[vencedor].json()
        assert dado["id_ordem"] == str(ordem_id)
        if concorrente:
            assert respostas[codigos.index(409)].json()["detail"] == CONFLITOS[operacao]
        esperado = original.copy()
        if operacao == "iniciar":
            assert _data(dado["iniciado_em"]) is not None
            esperado.update(status="EM_EXECUCAO", iniciado_em=_data(dado["iniciado_em"]))
        elif operacao == "finalizar":
            assert _data(dado["concluido_em"]) is not None
            esperado.update(status="CONCLUIDA", concluido_em=_data(dado["concluido_em"]))
        else:
            esperado.update(tempo_real_execucao_minutos=_decimal(payloads[vencedor]["tempo_real_execucao_minutos"]),
                            versao_tempo_real=original["versao_tempo_real"] + 1)
        assert atual == esperado
        assert dado["status"] == atual["status"]
        assert _data(dado["iniciado_em"]) == atual["iniciado_em"]
        assert _data(dado["concluido_em"]) == atual["concluido_em"]
        assert _decimal(dado["tempo_real_execucao_minutos"]) == atual["tempo_real_execucao_minutos"]
        assert dado["versao_tempo_real"] == atual["versao_tempo_real"]
        assert historico == historico_original
    assert all(historico[k] == v for k, v in historico_original.items())
    if atual["status"] == "EM_EXECUCAO":
        assert atual["iniciado_em"] is not None and atual["concluido_em"] is None
    elif atual["status"] == "CONCLUIDA":
        assert atual["iniciado_em"] is not None and atual["concluido_em"] >= atual["iniciado_em"]
    assert all(v["registrado_em"] >= atual["iniciado_em"] for v in historico.values())
    r = a.get(consulta)
    assert r.status_code == 200, r.text
    item = next(i for i in r.json()["itens"] if i["ordem_id"] == str(ordem_id))
    assert item["status_ordem"] == atual["status"]
    assert _data(item["iniciado_em"]) == atual["iniciado_em"]
    assert _data(item["concluido_em"]) == atual["concluido_em"]
    assert _decimal(item["tempo_real_execucao_minutos"]) == atual["tempo_real_execucao_minutos"]
    assert item["versao_tempo_real"] == atual["versao_tempo_real"]
    r = a.get(f"{_rota(ordem_id)}/interrupcoes")
    assert r.status_code == 200, r.text
    assert {i["id_interrupcao"]: {"motivo": i["motivo"], "registrado_em": _data(i["registrado_em"])}
            for i in r.json()} == historico


@pytest.mark.parametrize("operacao", OPERACOES)
@pytest.mark.parametrize("rodada", range(1, 6))
def test_atualizacoes_concorrentes(driver03, operacao, rodada):
    antes = _preparar(driver03, operacao, rodada)
    payloads = _payloads(operacao, antes[0]["versao_tempo_real"])
    respostas = _disparar(driver03, operacao, payloads)
    depois = _snapshot(driver03[0], driver03[3])
    _registrar(operacao, rodada, True, antes, depois, respostas)
    _verificar(driver03, operacao, antes, depois, respostas, payloads)


@pytest.mark.parametrize("operacao", OPERACOES)
def test_atualizacao_sem_concorrencia(driver03, operacao):
    antes = _preparar(driver03, operacao, 2)
    payloads = _payloads(operacao, antes[0]["versao_tempo_real"])[:1]
    respostas = [_enviar(driver03[1], _rota(driver03[3]), operacao, payloads[0])]
    depois = _snapshot(driver03[0], driver03[3])
    _registrar(operacao, 0, False, antes, depois, respostas)
    _verificar(driver03, operacao, antes, depois, respostas, payloads)


@pytest.mark.parametrize("primeira", ["interrupcoes", "finalizar"],
                         ids=["interrupcao-primeiro", "finalizacao-primeiro"])
def test_finalizacao_e_interrupcao_concorrentes(driver03, primeira):
    """Força as duas ordens de aquisição e comprova o bloqueio real no PostgreSQL."""
    state, a, b, ordem_id, consulta = driver03
    rota = _rota(ordem_id)
    antes = _preparar(driver03, "finalizar", 2)
    barreira = Barrier(2, timeout=20)
    adquirido = Event()
    liberar = Event()
    pids = {}
    motivo = "Interrupção concorrente com finalização"

    def identificar(statement):
        sql = " ".join(statement.lower().split())
        if sql.startswith("select ") and "from ordens_producao" in sql and "for share" in sql:
            return "interrupcoes"
        if sql.startswith("select ") and "from ordens_producao" in sql and "for update" in sql:
            return "finalizar"
        return None

    def antes_sql(conn, cursor, statement, parameters, context, executemany):
        operacao = identificar(statement)
        if operacao is None:
            return
        # Cursor DBAPI direto: obtém PID sem disparar novamente os eventos SQLAlchemy.
        with conn.connection.dbapi_connection.cursor() as cursor_pid:
            cursor_pid.execute("SELECT pg_backend_pid()")
            pids[operacao] = cursor_pid.fetchone()[0]
        barreira.wait()
        if operacao != primeira:
            assert adquirido.wait(20), "A primeira operação não adquiriu o bloqueio."

    def depois_sql(conn, cursor, statement, parameters, context, executemany):
        if identificar(statement) == primeira:
            # SQL crítico concluído, transação ainda aberta: segura o bloqueio.
            adquirido.set()
            assert liberar.wait(30), "A verificação de bloqueio não terminou."

    segunda = "finalizar" if primeira == "interrupcoes" else "interrupcoes"
    event.listen(state.engine, "before_cursor_execute", antes_sql)
    event.listen(state.engine, "after_cursor_execute", depois_sql)
    bloqueio_confirmado = False
    try:
        with ThreadPoolExecutor(max_workers=2) as executor:
            f_interrupcao = executor.submit(_enviar, a, rota, "interrupcoes", {"motivo": motivo})
            f_finalizacao = executor.submit(_enviar, b, rota, "finalizar")
            try:
                assert adquirido.wait(20), "A primeira operação não chegou ao SQL crítico."
                assert set(pids) == {"interrupcoes", "finalizar"}
                assert pids[primeira] != pids[segunda]
                # Terceira conexão observa a segunda transação esperando a primeira.
                with state.engine.connect() as observador:
                    limite = monotonic() + 10
                    while monotonic() < limite:
                        bloqueadores = observador.execute(
                            text("SELECT pg_blocking_pids(:pid)"), {"pid": pids[segunda]}
                        ).scalar_one()
                        if pids[primeira] in bloqueadores:
                            bloqueio_confirmado = True
                            break
                        sleep(0.05)
                assert bloqueio_confirmado, "O PostgreSQL não confirmou a espera pelo bloqueio concorrente."
            finally:
                liberar.set()
            r_interrupcao = f_interrupcao.result(timeout=45)
            r_finalizacao = f_finalizacao.result(timeout=45)
    finally:
        event.remove(state.engine, "after_cursor_execute", depois_sql)
        event.remove(state.engine, "before_cursor_execute", antes_sql)

    depois = _snapshot(state, ordem_id)
    original, historico_original = antes
    atual, historico = depois
    assert r_finalizacao.status_code == 200, r_finalizacao.text
    dado = r_finalizacao.json()
    assert dado["id_ordem"] == str(ordem_id)
    assert dado["status"] == "CONCLUIDA"
    assert atual == dict(original, status="CONCLUIDA", concluido_em=_data(dado["concluido_em"]))
    assert atual["iniciado_em"] <= atual["concluido_em"]
    assert _data(dado["iniciado_em"]) == atual["iniciado_em"]
    assert _decimal(dado["tempo_real_execucao_minutos"]) == atual["tempo_real_execucao_minutos"]
    assert dado["versao_tempo_real"] == atual["versao_tempo_real"]
    esperado = historico_original.copy()
    if primeira == "interrupcoes":
        assert r_interrupcao.status_code == 201, r_interrupcao.text
        registro = r_interrupcao.json()
        assert registro["ordem_id"] == str(ordem_id)
        assert registro["motivo"] == motivo
        assert registro["id_interrupcao"] not in historico_original
        instante = _data(registro["registrado_em"])
        assert atual["iniciado_em"] <= instante <= atual["concluido_em"]
        esperado[registro["id_interrupcao"]] = {"motivo": motivo, "registrado_em": instante}
    else:
        assert r_interrupcao.status_code == 409, r_interrupcao.text
        assert r_interrupcao.json()["detail"] == CONFLITOS["interrupcoes"]
    assert historico == esperado
    resposta = a.get(consulta)
    assert resposta.status_code == 200, resposta.text
    item = next(i for i in resposta.json()["itens"] if i["ordem_id"] == str(ordem_id))
    assert item["status_ordem"] == atual["status"]
    assert _data(item["iniciado_em"]) == atual["iniciado_em"]
    assert _data(item["concluido_em"]) == atual["concluido_em"]
    assert _decimal(item["tempo_real_execucao_minutos"]) == atual["tempo_real_execucao_minutos"]
    assert item["versao_tempo_real"] == atual["versao_tempo_real"]
    resposta = a.get(f"{rota}/interrupcoes")
    assert resposta.status_code == 200, resposta.text
    assert {i["id_interrupcao"]: {"motivo": i["motivo"], "registrado_em": _data(i["registrado_em"])}
            for i in resposta.json()} == esperado
    print("DRIVER03_QA " + json.dumps({
        "primeira_operacao": primeira, "segunda_operacao": segunda,
        "bloqueio_confirmado": bloqueio_confirmado, "antes": antes, "depois": depois,
        "respostas": [{"operacao": "interrupcoes", "http": r_interrupcao.status_code, "corpo": r_interrupcao.json()},
                      {"operacao": "finalizar", "http": r_finalizacao.status_code, "corpo": r_finalizacao.json()}],
    }, ensure_ascii=True, default=str))
