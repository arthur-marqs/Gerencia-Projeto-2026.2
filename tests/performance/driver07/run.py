"""Executa o Driver07 com k6 e audita a persistência no PostgreSQL."""

import argparse
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
BACKEND = ROOT / "backend"


def horario():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def salvar(caminho, dados):
    caminho.write_text(
        json.dumps(dados, ensure_ascii=False, indent=2, default=str) + "\n",
        encoding="utf-8",
    )


def calcular_sha256(caminho: Path) -> str:
    conteudo = caminho.read_bytes().replace(b"\r\n", b"\n")
    return hashlib.sha256(conteudo).hexdigest()


def exigir_variavel(nome):
    valor = os.environ.get(nome)
    if not valor:
        raise ValueError(f"Defina a variável de ambiente {nome}.")
    return valor


def conectar_banco(url):
    engine = create_engine(url, pool_pre_ping=True)
    return engine


def verificar_estado_inicial(engine, email, banco_esperado):
    with engine.connect() as db:
        banco, usuario = db.execute(
            text("SELECT current_database(), current_user")
        ).one()

        if banco != banco_esperado or usuario != "driver07_runner":
            raise ValueError(
                "A conexão não corresponde ao banco/usuário exclusivo do Driver07."
            )

        usuario_id = db.execute(
            text("SELECT id_usuario::text FROM usuarios WHERE email = :email"),
            {"email": email},
        ).scalar_one_or_none()

        if usuario_id is None:
            raise ValueError("Usuário Planejador do Driver07 não encontrado.")

        ordens = db.execute(
            text("""
                SELECT COUNT(*)
                FROM ordens_producao
                WHERE status = 'PENDENTE'
            """)
        ).scalar_one()

        sugestoes = db.execute(
            text("SELECT COUNT(*) FROM sugestoes_planejamento")
        ).scalar_one()

        itens = db.execute(
            text("SELECT COUNT(*) FROM itens_sugestao_planejamento")
        ).scalar_one()

        if ordens != 100:
            raise ValueError(f"Esperadas 100 ordens pendentes; encontradas {ordens}.")

        if sugestoes != 0 or itens != 0:
            raise ValueError(
                "A base já possui sugestões. Prepare um novo banco/massa "
                "para uma nova execução, sem apagar evidências anteriores."
            )

        versao = db.execute(
            text("SELECT current_setting('server_version')")
        ).scalar_one()

    return {
        "database": banco,
        "usuario_banco": usuario,
        "usuario_planejador_id": usuario_id,
        "ordens_pendentes_antes": ordens,
        "sugestoes_antes": sugestoes,
        "itens_antes": itens,
        "versao_postgresql": versao,
    }


def auditar_persistencia(engine, email, ids_esperados):
    esperados = set(ids_esperados)

    with engine.connect() as db:
        usuario_id = db.execute(
            text("SELECT id_usuario::text FROM usuarios WHERE email = :email"),
            {"email": email},
        ).scalar_one()

        sugestoes = db.execute(
            text("""
                SELECT
                    s.id_sugestao::text AS id,
                    s.criado_por::text AS criado_por,
                    s.planejamento_id::text AS planejamento_id,
                    s.geracao,
                    COUNT(i.ordem_id)::int AS total_itens,
                    COUNT(DISTINCT i.ordem_id)::int AS ordens_distintas
                FROM sugestoes_planejamento s
                LEFT JOIN itens_sugestao_planejamento i
                    ON i.sugestao_id = s.id_sugestao
                GROUP BY s.id_sugestao
                ORDER BY s.criado_em, s.id_sugestao
            """)
        ).mappings().all()

        detalhes = []
        todas_validas = len(sugestoes) == 30

        for sugestao in sugestoes:
            ids_itens = set(db.execute(
                text("""
                    SELECT ordem_id::text
                    FROM itens_sugestao_planejamento
                    WHERE sugestao_id = :id
                """),
                {"id": sugestao["id"]},
            ).scalars().all())

            valida = (
                sugestao["criado_por"] == usuario_id
                and sugestao["planejamento_id"] is None
                and sugestao["geracao"] is None
                and sugestao["total_itens"] == 100
                and sugestao["ordens_distintas"] == 100
                and ids_itens == esperados
            )

            todas_validas = todas_validas and valida

            detalhes.append({
                "id_sugestao": sugestao["id"],
                "total_itens": sugestao["total_itens"],
                "ordens_distintas": sugestao["ordens_distintas"],
                "ordens_esperadas_completas": ids_itens == esperados,
                "valida": valida,
            })

        total_itens = db.execute(
            text("SELECT COUNT(*) FROM itens_sugestao_planejamento")
        ).scalar_one()

        ordens_pendentes = db.execute(
            text("""
                SELECT COUNT(*)
                FROM ordens_producao
                WHERE status = 'PENDENTE'
            """)
        ).scalar_one()

        sessoes_ativas = db.execute(
            text("""
                SELECT COUNT(*)
                FROM sessoes
                WHERE id_usuario = :usuario_id
                  AND invalidada_em IS NULL
            """),
            {"usuario_id": usuario_id},
        ).scalar_one()

    return {
        "sugestoes_persistidas": len(sugestoes),
        "itens_persistidos": total_itens,
        "sugestoes_esperadas": 30,
        "itens_esperados": 3000,
        "ordens_pendentes_apos_ensaio": ordens_pendentes,
        "sessoes_ativas_apos_ensaio": sessoes_ativas,
        "sugestoes": detalhes,
        "todas_sugestoes_validas": todas_validas,
        "quantidade_correta": len(sugestoes) == 30 and total_itens == 3000,
        "ordens_preservadas": ordens_pendentes == 100,
        "sessao_encerrada": sessoes_ativas == 0,
        "aprovado": (
            todas_validas
            and total_itens == 3000
            and ordens_pendentes == 100
            and sessoes_ativas == 0
        ),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--k6", default="k6")
    parser.add_argument(
        "--ambiente",
        choices=["local", "homologacao"],
        default="local",
    )
    args = parser.parse_args()

    if args.out.exists():
        parser.error("Use um diretório novo de evidências.")

    try:
        api = exigir_variavel("DRIVER07_API").rstrip("/")
        caminho_massa = Path(
            exigir_variavel("DRIVER07_MASSA")
        ).resolve()

        exigir_variavel("DRIVER07_PASSWORD")
        url_banco = make_url(
            exigir_variavel("DRIVER07_DATABASE_URL")
        )

        banco_teste = os.environ.get(
            "DRIVER07_TEST_DATABASE",
            "driver07_test",
        )

        if not api.startswith(("http://", "https://")):
            raise ValueError("DRIVER07_API precisa ser uma URL HTTP ou HTTPS.")

        if not caminho_massa.is_file():
            raise ValueError("Arquivo de manifesto da massa não encontrado.")

        if (
            url_banco.get_backend_name() != "postgresql"
            or url_banco.database != banco_teste
        ):
            raise ValueError(
                f"A execução exige exclusivamente {banco_teste}."
            )

        massa = json.loads(
            caminho_massa.read_text(encoding="utf-8")
        )

        if massa.get("driver") != "Driver07" or len(massa.get("ordens_ids", [])) != 100:
            raise ValueError("Manifesto incompatível com o Driver07.")

        engine = conectar_banco(url_banco)

        estado_inicial = verificar_estado_inicial(
            engine,
            massa["conta"]["email"],
            banco_teste,
        )

        versao_k6 = subprocess.check_output(
            [args.k6, "version"],
            text=True,
            stderr=subprocess.STDOUT,
        ).strip()

    except (KeyError, ValueError, OSError, subprocess.CalledProcessError) as erro:
        parser.exit(1, f"Preparação recusada: {erro}\n")

    args.out.mkdir(parents=True)
    saida = args.out.resolve()

    script_saida = saida / "driver07.js"
    massa_saida = saida / "massa.json"
    amostras_saida = saida / "amostras.json"
    resultados_saida = saida / "resultados.json"
    log_saida = saida / "k6.log"

    shutil.copyfile(HERE / "driver07.js", script_saida)
    shutil.copyfile(caminho_massa, massa_saida)

    arquivos_hash = [
        "tests/performance/driver07/seed.py",
        "tests/performance/driver07/driver07.js",
        "tests/performance/driver07/run.py",
        "backend/app/api/routes/sugestoes_planejamento.py",
        "backend/app/services/sequenciamento.py",
        "backend/app/services/sequenciamento_maquinas.py",
        "backend/app/services/distribuicao_maquinas.py",
    ]

    hashes = {
        nome: calcular_sha256(ROOT / nome)
        for nome in arquivos_hash
    }

    def git(comando):
        return subprocess.check_output(
            ["git", *comando],
            cwd=ROOT,
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()

    ambiente = {
        "tipo": args.ambiente,
        "api": api,
        "banco": estado_inicial["database"],
        "usuario_banco": estado_inicial["usuario_banco"],
        "versao_postgresql": estado_inicial["versao_postgresql"],
        "sistema_operacional": platform.platform(),
        "python": platform.python_version(),
        "processadores_logicos": os.cpu_count(),
        "k6": versao_k6,
        "observacao": (
            "API e PostgreSQL locais; resultado preliminar, não equivale "
            "ao aceite em homologação."
            if args.ambiente == "local"
            else "Ambiente informado como homologação; conferir sua infraestrutura."
        ),
    }

    manifesto = {
        "driver": "Driver07",
        "inicio": horario(),
        "commit": git(["rev-parse", "HEAD"]),
        "branch": git(["branch", "--show-current"]),
        "alteracoes_locais": git(["status", "--porcelain"]).splitlines(),
        "ambiente": ambiente,
        "massa_criada_em": massa.get("criado_em"),
        "arquivos_sha256": hashes,
        "estado_inicial": estado_inicial,
        "comando": [
            args.k6,
            "run",
            "--out",
            f"json={amostras_saida}",
            str(script_saida),
        ],
        "codigo_saida_k6": None,
        "resultados": None,
        "auditoria_banco": None,
    }

    salvar(saida / "ambiente.json", ambiente)
    salvar(saida / "manifesto.json", manifesto)

    ambiente_k6 = dict(os.environ)
    ambiente_k6["DRIVER07_API"] = api
    ambiente_k6["DRIVER07_MASSA"] = str(massa_saida)
    ambiente_k6["DRIVER07_SUMMARY"] = str(resultados_saida)
    ambiente_k6["K6_NO_USAGE_REPORT"] = "true"

    # O k6 não precisa receber credenciais de conexão direta ao PostgreSQL.
    for nome in ("DRIVER07_DATABASE_URL", "DB_PASSWORD", "DB_USER"):
        ambiente_k6.pop(nome, None)

    comando = [
        args.k6,
        "run",
        "--out",
        f"json={amostras_saida}",
        str(script_saida),
    ]

    print("Driver07: iniciando 30 execuções sequenciais com 1 VU.", flush=True)
    print(f"API: {api}", flush=True)
    print(f"Ambiente: {args.ambiente}", flush=True)
    print(f"SHA avaliado: {manifesto['commit']}", flush=True)

    inicio_execucao = horario()

    with log_saida.open("w", encoding="utf-8") as log:
        codigo = subprocess.run(
            comando,
            cwd=ROOT,
            env=ambiente_k6,
            stdout=log,
            stderr=subprocess.STDOUT,
            check=False,
        ).returncode

    manifesto["inicio_k6"] = inicio_execucao
    manifesto["fim_k6"] = horario()
    manifesto["codigo_saida_k6"] = codigo

    resultados = None
    if resultados_saida.is_file():
        resultados = json.loads(resultados_saida.read_text(encoding="utf-8"))
        manifesto["resultados"] = resultados

    try:
        auditoria = auditar_persistencia(
            engine,
            massa["conta"]["email"],
            massa["ordens_ids"],
        )
    finally:
        engine.dispose()

    manifesto["auditoria_banco"] = {
        chave: valor
        for chave, valor in auditoria.items()
        if chave != "sugestoes"
    }

    salvar(saida / "auditoria-banco.json", auditoria)
    manifesto["fim"] = horario()
    salvar(saida / "manifesto.json", manifesto)

    print("\n=== RESULTADO DO K6 ===")
    print(json.dumps(resultados, ensure_ascii=False, indent=2))

    print("\n=== AUDITORIA DO BANCO ===")
    print(json.dumps(manifesto["auditoria_banco"], ensure_ascii=False, indent=2))

    thresholds_ok = bool(resultados and resultados.get("atendeu_thresholds"))
    persistencia_ok = auditoria["aprovado"]

    if codigo == 0 and thresholds_ok and persistencia_ok:
        print("\nDriver07: thresholds e persistência aprovados.")
        return 0

    print("\nDriver07: execução reprovada ou incompleta. Consulte as evidências.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
