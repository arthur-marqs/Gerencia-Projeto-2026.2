"""Executa smoke ou carga do Driver09 contra uma API local e isolada."""
import argparse
import csv
import getpass
import hashlib
import json
import os
import platform
import socket
import subprocess
import sys
import time
from collections import Counter
from datetime import datetime
from decimal import Decimal
from uuid import UUID
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

from massa import BANCO

HERE = Path(__file__).resolve().parent
RAIZ = HERE.parents[2]
BACKEND = RAIZ / "backend"
PRIVADO = RAIZ / ".tmp" / "driver09"
API = "http://127.0.0.1:8019"


def salvar(path, dados):
    path.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def git(*args):
    result = subprocess.run(["git", *args], cwd=RAIZ, capture_output=True,
                            text=True, encoding="utf-8", errors="replace", check=True)
    return result.stdout.strip()


def fingerprint():
    arquivos = sorted(
        list((BACKEND / "app").rglob("*.py"))
        + list((BACKEND / "migrations").rglob("*.py"))
        + list(HERE.glob("*.py")) + list(HERE.glob("*.js")) + list(HERE.glob("*.mjs"))
        + [BACKEND / "requirements.txt"]
    )
    hashes = {p.relative_to(RAIZ).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in arquivos}
    return hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()


def snapshot(engine):
    from sqlalchemy import select, text
    from app.models import OrdemProducao as O, InterrupcaoProducao as I

    with engine.connect() as c:
        if c.scalar(text("SELECT current_database()")) != BANCO:
            raise RuntimeError("Banco incorreto.")
        postgres = c.scalar(text("SHOW server_version"))
        ordens = {
            str(r.id_ordem): (r.status, r.versao_tempo_real, str(r.tempo_real_execucao_minutos),
                              r.iniciado_em, r.concluido_em)
            for r in c.execute(select(O.id_ordem, O.status, O.versao_tempo_real,
                                     O.tempo_real_execucao_minutos, O.iniciado_em, O.concluido_em))
        }
        interrupcoes = {}
        for r in c.execute(select(I.ordem_id, I.motivo, I.registrado_em)):
            interrupcoes.setdefault(str(r.ordem_id), []).append((r.motivo, r.registrado_em))
        return postgres, ordens, interrupcoes


def pendente(ordem, interrupcoes, oid):
    return ordem == ("PENDENTE", 0, "None", None, None) and not interrupcoes.get(oid)


def sessoes_do_teste(engine, massa):
    from sqlalchemy import select, text
    from app.models import Sessao

    ids = [UUID(c["usuario_id"]) for c in massa["contas"]]
    with engine.connect() as c:
        if c.scalar(text("SELECT current_database()")) != BANCO:
            raise RuntimeError("Banco incorreto para auditoria de sessões.")
        return {r.id_sessao: (r.id_usuario, r.invalidada_em)
                for r in c.execute(select(Sessao.id_sessao, Sessao.id_usuario, Sessao.invalidada_em)
                                   .where(Sessao.id_usuario.in_(ids)))}


def conferir_sessoes(engine, massa, anteriores, modo):
    from sqlalchemy import func, text, update
    from app.models import Sessao

    atuais = sessoes_do_teste(engine, massa)
    novas = {k: v for k, v in atuais.items() if k not in anteriores}
    previstas = massa["contas"] if modo == "carga" else [
        next(c for c in massa["contas"] if c["perfil"] == perfil)
        for perfil in ("PLANEJADOR", "OPERADOR")
    ]
    esperados = {UUID(c["usuario_id"]) for c in previstas}
    abertas = [k for k, (_, invalidada) in novas.items() if invalidada is None]
    if abertas:
        # Somente sessões recém-criadas das contas sintéticas no banco dedicado.
        with engine.begin() as c:
            if c.scalar(text("SELECT current_database()")) != BANCO:
                raise RuntimeError("Banco incorreto para encerramento de sessões.")
            c.execute(update(Sessao).where(Sessao.id_sessao.in_(abertas),
                                           Sessao.invalidada_em.is_(None))
                      .values(invalidada_em=func.clock_timestamp()))
    return {
        "sessoes_criadas": len(novas),
        "usuarios_distintos": len({v[0] for v in novas.values()}),
        "contas_correspondem": len(novas) == len(esperados) and {v[0] for v in novas.values()} == esperados,
        "sessoes_revogadas_pelo_executor": len(abertas),
    }


def selecionar(massa, estado, modo):
    _, ordens, interrupcoes = estado
    operadores = [c for c in massa["contas"] if c["perfil"] == "OPERADOR"]
    ids = {o["ordem_id"] for c in operadores for o in c["ordens_smoke"] + c["ordens_carga"]}
    if set(ordens) != ids or len(ids) != massa["total_ordens"]:
        raise RuntimeError("A base não corresponde à massa preparada.")
    if modo == "smoke":
        for i, o in enumerate(operadores[0]["ordens_smoke"]):
            if pendente(ordens[o["ordem_id"]], interrupcoes, o["ordem_id"]):
                return i, {o["ordem_id"]}
        raise RuntimeError("Todas as ordens de smoke já foram utilizadas.")
    autorizadas = {o["ordem_id"] for c in operadores for o in c["ordens_carga"]}
    if not all(pendente(ordens[oid], interrupcoes, oid) for oid in autorizadas):
        raise RuntimeError("A reserva oficial já contém ordens utilizadas. Não repita a carga sobre ela.")
    return 0, autorizadas


def conferir_persistencia(antes, depois, permitidas):
    _, a, ia = antes
    _, d, idp = depois
    alteradas = {oid for oid in set(a) | set(d) if a.get(oid) != d.get(oid) or ia.get(oid) != idp.get(oid)}
    validas = set()
    for oid in alteradas & permitidas:
        ordem = d.get(oid)
        interrupcoes = idp.get(oid, [])
        if not ordem:
            continue
        status, versao, minutos, inicio, fim = ordem
        if (status == "CONCLUIDA" and versao == 1 and minutos != "None" and Decimal(minutos) == 25
                and inicio is not None and fim is not None and inicio <= fim
                and len(interrupcoes) == 1 and interrupcoes[0][0] == "Interrupção sintética Driver09"
                and inicio <= interrupcoes[0][1] <= fim):
            validas.add(oid)
    return {
        "ordens_alteradas": len(alteradas), "ordens_concluidas_validadas": len(validas),
        "alteracoes_fora_da_reserva": len(alteradas - permitidas),
        "ordens_incompletas_ou_incorretas": len(alteradas - validas),
    }


def extrair_amostras(raw, destino):
    operacoes = Counter()
    resultados = Counter()
    vus = set()
    amostras = 0
    ate2s = 0
    max_ms = 0
    vus_max = 0
    with raw.open(encoding="utf-8") as origem, destino.open("w", newline="", encoding="utf-8") as saida:
        writer = csv.writer(saida)
        writer.writerow(["instante", "vu", "perfil", "operacao", "resultado", "duracao_ms"])
        for linha in origem:
            dado = json.loads(linha)
            if dado.get("type") != "Point":
                continue
            metrica, ponto = dado["metric"], dado["data"]
            if metrica == "vus":
                vus_max = max(vus_max, ponto["value"])
            if metrica != "driver09_tempo_ms":
                continue
            tags, ms = ponto["tags"], ponto["value"]
            op, resultado, perfil, vu = (tags[k] for k in ("operacao", "resultado", "perfil", "vu"))
            writer.writerow([ponto["time"], vu, perfil, op, resultado, ms])
            amostras += 1
            ate2s += ms <= 2000
            max_ms = max(max_ms, ms)
            operacoes[op] += 1
            resultados[resultado] += 1
            vus.add(vu)
            if op == "conferir_interrupcao" and resultado == "valida":
                operacoes["ciclos_operador_confirmados"] += 1
    return {
        "amostras": amostras, "ate_2s": ate2s, "max_ms": max_ms, "vus_distintos": len(vus),
        "vus_max_observados": vus_max, "por_operacao": dict(operacoes), "por_resultado": dict(resultados),
    }


def aguardar_api(proc):
    for _ in range(60):
        if proc.poll() is not None:
            raise RuntimeError("A API encerrou antes de iniciar.")
        try:
            with urlopen(API + "/api/health", timeout=1) as resposta:
                if resposta.status == 200 and json.load(resposta).get("status") == "ok":
                    return
        except (URLError, TimeoutError, OSError):
            time.sleep(0.5)
    raise RuntimeError("A API isolada não respondeu.")


def executar(modo):
    sys.path.insert(0, str(BACKEND))
    os.chdir(BACKEND)
    os.environ["DB_NAME"] = BANCO
    from app.core.config import settings
    from sqlalchemy import create_engine
    from sqlalchemy.engine import URL

    if settings.db_name != BANCO or settings.db_host not in ("localhost", "127.0.0.1", "::1"):
        raise RuntimeError("Apenas PostgreSQL local dedicado é permitido.")
    massa_path = PRIVADO / "massa.json"
    massa = json.loads(massa_path.read_text(encoding="utf-8"))
    if massa.get("banco") != BANCO or massa.get("driver") != "SC-62":
        raise RuntimeError("Manifesto incorreto.")
    codigo = fingerprint()
    massa_sha = hashlib.sha256(massa_path.read_bytes()).hexdigest()
    if modo == "carga":
        aprovados = []
        for p in PRIVADO.glob("smoke-*/manifesto.json"):
            registro = json.loads(p.read_text(encoding="utf-8"))
            if registro.get("atendeu_execucao") is True and registro.get("fingerprint") == codigo and registro.get("massa_sha256") == massa_sha:
                aprovados.append(p)
        if not aprovados:
            raise RuntimeError("Execute um smoke aprovado sobre esta massa e esta versão antes da carga.")

    senha = getpass.getpass("Senha das contas sintéticas Driver09 (a mesma do seed): ")
    if not senha:
        raise RuntimeError("Senha não informada.")
    url = URL.create("postgresql+psycopg", username=settings.db_user, password=settings.db_password,
                     host=settings.db_host, port=settings.db_port, database=BANCO)
    engine = create_engine(url, hide_parameters=True)
    antes = snapshot(engine)
    sessoes_antes = sessoes_do_teste(engine, massa)
    if any(invalidada is None for _, invalidada in sessoes_antes.values()):
        raise RuntimeError("Há sessões sintéticas não encerradas. Revise a execução anterior antes de prosseguir.")
    slot, permitidas = selecionar(massa, antes, modo)
    with socket.socket() as s:
        s.bind(("127.0.0.1", 8019))
    pasta = PRIVADO / f"{modo}-{datetime.now().strftime('%Y%m%d-%H%M%S-%f')}"
    pasta.mkdir()
    raw, resumo = pasta / "amostras-brutas.json", pasta / "resultados.json"
    manifest = {
        "driver": "SC-62", "modo": modo, "inicio": datetime.now().astimezone().isoformat(),
        "commit": git("rev-parse", "HEAD"), "branch": git("branch", "--show-current"),
        "arvore_modificada": bool(git("status", "--porcelain")), "fingerprint": codigo,
        "massa_sha256": massa_sha, "banco": BANCO, "postgresql": antes[0],
        "sistema": platform.platform(), "cpu_logicas": os.cpu_count(), "python": platform.python_version(),
        "k6": subprocess.check_output(["k6", "version"], text=True).strip(),
        "ambiente": "local; banco, API e gerador na mesma máquina",
        "api": API, "workers": 1, "ordens_reservadas": len(permitidas),
        "atendeu_execucao": False,
    }
    salvar(pasta / "manifesto.json", manifest)
    api_env = dict(os.environ, DB_NAME=BANCO, COOKIE_SECURE="false", PYTHONUTF8="1")
    # Evita configurações herdadas (inclusive HTTP debug) e nunca passa senha do DB pelo CLI.
    k6_env = {k: v for k, v in os.environ.items()
              if not k.upper().startswith(("K6_", "D09_", "DB_"))
              and k.upper() not in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY")}
    k6_env.update(D09_MASSA=str(massa_path), D09_MODO=modo, D09_SMOKE_SLOT=str(slot),
                  D09_PASSWORD=senha, D09_SUMMARY=str(resumo), K6_NO_USAGE_REPORT="true",
                  NO_PROXY="127.0.0.1,localhost")
    cmd_api = [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1",
               "--port", "8019", "--workers", "1", "--no-access-log"]
    cmd_k6 = ["k6", "run", "--out", f"json={raw}", str(HERE / "driver09.js")]
    print(f"Executando {modo} no banco {BANCO}, evidências em {pasta.relative_to(RAIZ)}.", flush=True)
    print("Aguarde até o término. A carga oficial tem 180 segundos, além de login e encerramento.", flush=True)
    try:
        with (pasta / "api.log").open("w", encoding="utf-8") as log:
            proc = subprocess.Popen(cmd_api, cwd=BACKEND, env=api_env, stdout=log, stderr=subprocess.STDOUT)
            try:
                aguardar_api(proc)
                with (pasta / "k6.log").open("w", encoding="utf-8") as klog:
                    result = subprocess.run(cmd_k6, cwd=RAIZ, env=k6_env, stdout=klog, stderr=subprocess.STDOUT)
                    manifest["codigo_k6"] = result.returncode
            finally:
                if proc.poll() is None:
                    proc.terminate()
                try:
                    proc.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
        manifest["sessoes"] = conferir_sessoes(engine, massa, sessoes_antes, modo)
        persistencia = conferir_persistencia(antes, snapshot(engine), permitidas)
        salvar(pasta / "persistencia.json", persistencia)
        manifest["persistencia"] = persistencia
        if raw.exists() and resumo.exists():
            audit = extrair_amostras(raw, pasta / "latencias.csv")
            salvar(pasta / "auditoria.json", audit)
            metricas = json.loads(resumo.read_text(encoding="utf-8"))
            total = audit["amostras"]
            usuarios = 2 if modo == "smoke" else 20
            confirmados = audit["por_operacao"].get("ciclos_operador_confirmados", 0)
            manifest["atendeu_execucao"] = bool(
                manifest["codigo_k6"] == 0 and metricas["atendeu_thresholds"] and total > 0
                and manifest["sessoes"]["contas_correspondem"]
                and manifest["sessoes"]["sessoes_revogadas_pelo_executor"] == 0
                and total == metricas["tentativas"] == metricas["validas"]
                and total == audit["por_resultado"].get("valida", 0)
                and audit["ate_2s"] * 100 >= total * 95 and audit["max_ms"] <= 5000
                and audit["vus_distintos"] == usuarios
                and (modo == "smoke" or audit["vus_max_observados"] == 20)
                and confirmados > 0 and confirmados == persistencia["ordens_concluidas_validadas"]
                and persistencia["alteracoes_fora_da_reserva"] == 0
                and persistencia["ordens_incompletas_ou_incorretas"] == 0
            )
            print(f"Requisições: {total}; p95: {metricas['p95_ms']} ms; máximo: {metricas['max_ms']} ms")
            print(f"Falhas técnicas: {metricas['erros_tecnicos']}; conflitos: {metricas['conflitos']}; "
                  f"respostas incorretas: {metricas['incorretas']}")
            print(f"Ordens concluídas e conferidas no banco: {persistencia['ordens_concluidas_validadas']}")
        print("Resultado local:", "APROVADO" if manifest["atendeu_execucao"] else "NÃO APROVADO")
        return 0 if manifest["atendeu_execucao"] else 1
    finally:
        try:
            if "sessoes" not in manifest:
                manifest["sessoes"] = conferir_sessoes(engine, massa, sessoes_antes, modo)
        except Exception:
            manifest["encerramento_sessoes_pendente"] = True
            manifest["atendeu_execucao"] = False
            print("Falha ao conferir/encerrar sessões sintéticas. Verifique o banco dedicado.")
        finally:
            engine.dispose()
        manifest["fim"] = datetime.now().astimezone().isoformat()
        salvar(pasta / "manifesto.json", manifest)
        print(f"Evidências privadas: {pasta.relative_to(RAIZ)}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--modo", choices=("smoke", "carga"), required=True)
    args = parser.parse_args()
    sys.exit(executar(args.modo))
