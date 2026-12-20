"""Identificadores e dados sintéticos do Driver09, sem credenciais."""
from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

BANCO = "setupflow_driver09_test"
PLANEJADORES = 10
OPERADORES = 10
ORDENS_POR_OPERADOR = 200
ORDENS_SMOKE = 5
PAGINA = 50


def novo_id():
    return str(uuid4())


def criar_massa():
    contas = [
        {"usuario_id": novo_id(), "email": f"driver09-planejador-{i:02}@example.com",
         "perfil": "PLANEJADOR"}
        for i in range(1, PLANEJADORES + 1)
    ]
    for i in range(1, OPERADORES + 1):
        n_smoke = ORDENS_SMOKE if i == 1 else 0
        ordens = [
            {"ordem_id": novo_id(), "codigo": f"D09-OP-{i:02}-{pos:03}",
             "posicao": pos}
            for pos in range(1, ORDENS_POR_OPERADOR + n_smoke + 1)
        ]
        contas.append({
            "usuario_id": novo_id(), "email": f"driver09-operador-{i:02}@example.com",
            "perfil": "OPERADOR", "maquina_id": novo_id(), "codigo_maquina": f"D09-M-{i:02}",
            "planejamento_id": novo_id(), "aprovacao_id": novo_id(),
            "ordens_smoke": ordens[:n_smoke], "ordens_carga": ordens[n_smoke:],
            "total_ordens": len(ordens),
        })
    return {
        "driver": "SC-62", "criado_em": datetime.now(timezone.utc).isoformat(),
        "banco": BANCO, "usuarios_simultaneos": PLANEJADORES + OPERADORES,
        "ordens_por_operador": ORDENS_POR_OPERADOR,
        "total_ordens": OPERADORES * ORDENS_POR_OPERADOR + ORDENS_SMOKE,
        "tamanho_pagina": PAGINA, "familia_id": novo_id(), "produto_id": novo_id(),
        "prazo": (date.today() + timedelta(days=30)).isoformat(),
        "contas": contas,
    }
