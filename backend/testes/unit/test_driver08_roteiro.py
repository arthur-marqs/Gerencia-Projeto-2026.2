"""O executor prolonga a janela sem somar amostras de rodadas diferentes."""
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace

import pytest


@pytest.mark.parametrize("contagens,codigos,limite,esperado,duracoes", [
    ([500, 1100], [99, 0], 1800, 0, [300, 661]),
    ([1100], [99], 1800, 99, [300]),  # Ter amostras não suprime falha de threshold.
    ([0], [99], 1800, 99, [300]),  # Não repete indefinidamente sem progresso.
    ([500], [99], 300, 99, [300]),  # Limite de duração não produz aceite parcial.
])
def test_extensao_e_falhas_preservam_rodadas(tmp_path, monkeypatch, contagens, codigos, limite, esperado, duracoes):
    raiz = Path(__file__).resolve().parents[3]
    spec = importlib.util.spec_from_file_location("driver08_run", raiz / "tests/performance/driver08/run.py")
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    massa, ambiente, saida = tmp_path / "massa.json", tmp_path / "ambiente.json", tmp_path / "saida"
    massa.write_text("{}", encoding="utf-8")
    ambiente.write_text("{}", encoding="utf-8")
    monkeypatch.setenv("DRIVER08_API", "http://homologacao")
    monkeypatch.setenv("DRIVER08_MASSA", str(massa))
    monkeypatch.setenv("DRIVER08_PASSWORD", "senha-sintetica")
    monkeypatch.setattr(modulo.sys, "argv", ["run.py", "--out", str(saida), "--environment", str(ambiente),
                                           "--max-measurement-seconds", str(limite)])
    monkeypatch.setattr(modulo.subprocess, "check_output", lambda *args, **kwargs: "versao-teste\n")
    executadas = []

    def k6(comando, env, stdout, stderr):
        indice = len(executadas)
        executadas.append(int(env["DRIVER08_MEDICAO_SEGUNDOS"]))
        Path(env["DRIVER08_SUMMARY"]).write_text(json.dumps({
            "resultados": {"carga": {"consultas_validas": contagens[indice]}},
        }), encoding="utf-8")
        return SimpleNamespace(returncode=codigos[indice])

    monkeypatch.setattr(modulo.subprocess, "run", k6)
    assert modulo.main() == esperado
    assert executadas == duracoes
    manifesto = json.loads((saida / "manifesto.json").read_text(encoding="utf-8"))
    assert len(manifesto["tentativas"]) == len(duracoes)
    for tentativa, contagem, duracao in zip(manifesto["tentativas"], contagens, duracoes):
        assert tentativa["resultados"]["carga"]["consultas_validas"] == contagem
        assert (saida / f"medicao-{duracao}s/resultados.json").exists()
    assert "senha-sintetica" not in (saida / "manifesto.json").read_text(encoding="utf-8")
