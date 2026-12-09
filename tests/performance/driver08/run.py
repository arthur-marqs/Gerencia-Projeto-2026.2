"""Executa k6 contra homologação e preserva roteiro, ambiente e resultados."""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from validate_evidence import verificar_arquivos

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]


def horario():
    return datetime.now(ZoneInfo("America/Sao_Paulo")).isoformat(timespec="seconds")


def salvar(path, dados):
    path.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--environment", type=Path, required=True, help="JSON com o ambiente efetivamente utilizado")
    parser.add_argument("--k6", default="k6")
    parser.add_argument("--measurement-seconds", type=int, default=300)
    parser.add_argument("--max-measurement-seconds", type=int, default=1800)
    args = parser.parse_args()
    if args.out.exists():
        parser.error("Use um diretório novo de evidências.")
    if not 300 <= args.measurement_seconds <= args.max_measurement_seconds:
        parser.error("A medição deve ter pelo menos 300s e respeitar o limite máximo.")
    for chave in ("DRIVER08_API", "DRIVER08_MASSA", "DRIVER08_PASSWORD"):
        if not os.environ.get(chave):
            parser.error(f"Defina {chave}.")
    ambiente = json.loads(args.environment.read_text(encoding="utf-8"))
    versao = subprocess.check_output([args.k6, "version"], text=True).strip()
    args.out.mkdir(parents=True)
    saida = args.out.resolve()
    shutil.copyfile(HERE / "driver08.js", saida / "roteiro.js")
    shutil.copyfile(os.environ["DRIVER08_MASSA"], saida / "massa.json")
    salvar(saida / "ambiente.json", ambiente)
    manifesto = {
        "inicio": horario(), "k6": versao, "api": os.environ["DRIVER08_API"],
        "commit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "alteracoes_locais": subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True).splitlines(),
        "ambiente": ambiente, "tentativas": [],
        "sha256_arquivos": {
            nome: hashlib.sha256((ROOT / nome).read_bytes()).hexdigest()
            for nome in (
                "backend/app/api/routes/aprovacoes_planejamento.py",
                "backend/app/services/leitura_sequencia_aprovada.py",
                "backend/app/schemas/aprovacao_planejamento.py",
                "backend/app/models/aprovacao_planejamento.py",
                "tests/performance/driver08/driver08.js",
                "tests/performance/driver08/seed.py",
                "tests/performance/driver08/run.py",
                "tests/performance/driver08/validate_evidence.py",
            )
        },
    }
    segundos = args.measurement_seconds
    while True:
        pasta = saida / f"medicao-{segundos}s"
        pasta.mkdir()
        resumo = pasta / "resultados.json"
        env = dict(os.environ, DRIVER08_MEDICAO_SEGUNDOS=str(segundos),
                   DRIVER08_MASSA=str(saida / "massa.json"), DRIVER08_SUMMARY=str(resumo),
                   K6_NO_USAGE_REPORT="true")
        comando = [args.k6, "run", "--out", f"json={pasta / 'amostras.json'}", str(saida / "roteiro.js")]
        tentativa = {"inicio": horario(), "medicao_segundos": segundos, "comando": comando}
        manifesto["tentativas"].append(tentativa)
        salvar(saida / "manifesto.json", manifesto)
        print(f"Driver08: aquecimento 60s, medição {segundos}s com 30 VUs e 100 consultas de ausência.", flush=True)
        with (pasta / "k6.log").open("w", encoding="utf-8") as log:
            codigo = subprocess.run(comando, env=env, stdout=log, stderr=subprocess.STDOUT).returncode
        try:
            verificar_arquivos(saida)
        except ValueError as erro:
            tentativa.update(fim=horario(), codigo_saida=codigo, evidencia_recusada=str(erro))
            salvar(saida / "manifesto.json", manifesto)
            print("Evidências recusadas por possível dado de autenticação; não publique essa pasta.")
            return 1
        tentativa.update(fim=horario(), codigo_saida=codigo)
        dados = json.loads(resumo.read_text(encoding="utf-8")) if resumo.exists() else None
        tentativa["resultados"] = dados["resultados"] if dados else None
        manifesto["fim"] = horario()
        salvar(saida / "manifesto.json", manifesto)
        validas = dados["resultados"]["carga"]["consultas_validas"] if dados else 0
        if dados and validas >= 1000:
            print(json.dumps(dados["resultados"], ensure_ascii=False, indent=2))
            return codigo
        if not dados or validas == 0 or segundos >= args.max_measurement_seconds:
            print("Ensaio incompleto: consulte manifesto.json e k6.log; mínimo de amostras não atingido.")
            return codigo or 1
        # Um novo ensaio completo mantém 30 VUs por uma janela contínua mais longa.
        # Não soma amostras de rodadas independentes para satisfazer o mínimo.
        segundos = min(args.max_measurement_seconds, max(segundos * 2, int(segundos * 1100 / validas) + 1))
        print(f"Menos de 1.000 consultas válidas. Repetindo com medição prolongada de {segundos}s.", flush=True)


if __name__ == "__main__":
    sys.exit(main())
