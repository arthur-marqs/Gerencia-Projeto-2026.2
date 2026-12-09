"""Recusa campos de autenticação e o formato de sessão do SetupFlow nas evidências."""
import argparse
import math
import re
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
EVIDENCIAS = "docs/releases/release3/sprint4/evidencias/driver08"
CAMPO_AUTENTICACAO = re.compile(
    r'''["'](?:setup_data|setupflow_session|authorization|cookies?|set-cookie|password|senha|senha_hash|token_hash)["']\s*:|\b(?:setupflow_session|authorization|cookies?|set-cookie)\s*[:=]''',
    re.IGNORECASE,
)
SESSAO = re.compile(r"(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])")


def verificar_texto(texto):
    if CAMPO_AUTENTICACAO.search(texto):
        raise ValueError("campo de autenticação proibido")
    for candidato in SESSAO.findall(texto):
        frequencias = Counter(candidato)
        entropia = -sum((n / 43) * math.log2(n / 43) for n in frequencias.values())
        # Distingue tokens aleatórios de identificadores longos, como nomes do Pytest.
        if entropia >= 4.25:
            raise ValueError("possível cookie de sessão do SetupFlow")


def verificar_arquivos(caminho):
    arquivos = [caminho] if caminho.is_file() else sorted(caminho.rglob("*"))
    total = 0
    for arquivo in arquivos:
        if arquivo.is_file() and arquivo.suffix.lower() in {".json", ".log", ".csv", ".xml"}:
            try:
                verificar_texto(arquivo.read_text(encoding="utf-8-sig"))
            except ValueError as erro:
                raise ValueError(f"{arquivo}: {erro}") from None
            total += 1
    return total


def verificar_historico(intervalo):
    commits = subprocess.check_output(["git", "rev-list", intervalo], cwd=ROOT, text=True).splitlines()
    for commit in commits:
        arquivos = subprocess.check_output(
            ["git", "ls-tree", "-r", "--name-only", commit, "--", EVIDENCIAS], cwd=ROOT, text=True,
        ).splitlines()
        for arquivo in arquivos:
            if Path(arquivo).suffix.lower() not in {".json", ".log", ".csv", ".xml"}:
                continue
            texto = subprocess.check_output(["git", "show", f"{commit}:{arquivo}"], cwd=ROOT).decode("utf-8-sig")
            try:
                verificar_texto(texto)
            except ValueError as erro:
                raise ValueError(f"commit {commit[:12]}, {arquivo}: {erro}") from None
    return len(commits)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", nargs="?", type=Path, default=ROOT / EVIDENCIAS)
    parser.add_argument("--history-range", help="Intervalo Git a auditar, por exemplo origin/main..HEAD")
    args = parser.parse_args()
    if not args.path.exists():
        parser.error("O caminho das evidências não existe.")
    try:
        total = verificar_arquivos(args.path)
        historico = verificar_historico(args.history_range) if args.history_range else 0
    except ValueError as erro:
        parser.exit(1, f"Evidências recusadas: {erro}. Valores omitidos.\n")
    print(f"Evidências verificadas: {total} arquivos; {historico} commits. Nenhum dado de autenticação detectado.")


if __name__ == "__main__":
    main()
