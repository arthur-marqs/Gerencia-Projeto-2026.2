"""Guardas para artefatos versionados e formatos de autenticação do ensaio."""
import importlib.util
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
SPEC = importlib.util.spec_from_file_location("auditoria_driver08", ROOT / "tests/performance/driver08/validate_evidence.py")
AUDITORIA = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(AUDITORIA)


@pytest.mark.parametrize("campo", ["setup_data", "setupflow_session", "cookies", "Authorization", "password", "senha_hash"])
def test_recusa_campos_de_autenticacao_sem_imprimir_valores(campo):
    segredo = "valor-sintetico-que-nao-deve-aparecer-no-erro"
    with pytest.raises(ValueError) as erro:
        AUDITORIA.verificar_texto(json.dumps({"k6": {campo: [segredo]}}))
    assert segredo not in str(erro.value)


def test_recusa_cookie_mesmo_sem_o_nome_do_campo():
    segredo = "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG"
    with pytest.raises(ValueError) as erro:
        AUDITORIA.verificar_texto(f"mensagem de log: {segredo}")
    assert segredo not in str(erro.value)


def test_recusa_cabecalho_de_autenticacao_em_log():
    with pytest.raises(ValueError):
        AUDITORIA.verificar_texto("Authorization: Bearer credencial-sintetica")


def test_aceita_metricas_hashes_e_identificadores_de_testes():
    AUDITORIA.verificar_texto(json.dumps({
        "metricas": {"p95_ms": 41, "p99_ms": 69}, "sha256": "a" * 64,
        "teste": "test_registra_data_e_preserva_ordem_em_execucao",
    }))


def test_evidencias_versionadas_nao_contem_dados_de_autenticacao():
    assert AUDITORIA.verificar_arquivos(ROOT / AUDITORIA.EVIDENCIAS) >= 11
