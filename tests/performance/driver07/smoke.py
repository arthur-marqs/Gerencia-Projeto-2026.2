"""Valida uma geração real do Driver07 e reverte todos os dados do smoke."""

import json
import os
import sys
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from fastapi.testclient import TestClient


ROOT = Path(__file__).resolve().parents[3]
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))

url = make_url(os.environ["DRIVER07_DATABASE_URL"])

if url.database != "driver07_test" or url.username != "driver07_runner":
    raise SystemExit("Smoke recusado: banco ou usuário incorreto.")

massa = json.loads(
    Path(os.environ["DRIVER07_MASSA"]).read_text(encoding="utf-8")
)

senha = os.environ["DRIVER07_PASSWORD"]

os.environ.update({
    "DB_USER": url.username,
    "DB_PASSWORD": url.password or "",
    "DB_HOST": url.host or "localhost",
    "DB_PORT": str(url.port or 5432),
    "DB_NAME": url.database,
    "COOKIE_SECURE": "false",
})

from app.api.deps import get_db
from app.main import app


engine = create_engine(url.set(drivername="postgresql+psycopg"))
connection = engine.connect()
transacao_externa = connection.begin()


def override_get_db():
    with Session(
        bind=connection,
        join_transaction_mode="create_savepoint",
        expire_on_commit=False,
    ) as db:
        yield db


try:
    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app, client=("127.0.0.1", 54321)) as client:
        print("=== AUTENTICAÇÃO ===")

        login = client.post(
            "/api/auth/login",
            json={
                "email": massa["conta"]["email"],
                "password": senha,
            },
        )

        if login.status_code != 200:
            raise RuntimeError(
                f"Login falhou: HTTP {login.status_code}: {login.text}"
            )

        usuario = login.json()["usuario"]

        if "PLANEJADOR" not in usuario.get("perfis", []):
            raise RuntimeError("O usuário não possui perfil PLANEJADOR.")

        print("Login aprovado; perfil PLANEJADOR confirmado.")

        print("\n=== GERAÇÃO DA SUGESTÃO ===")

        resposta = client.post(
            "/api/planejamentos/sugestoes",
            json={"ordens_ids": massa["ordens_ids"]},
        )

        if resposta.status_code != 201:
            raise RuntimeError(
                f"Geração falhou: HTTP {resposta.status_code}: {resposta.text}"
            )

        corpo = resposta.json()
        itens = corpo.get("itens", [])

        ids_esperados = set(massa["ordens_ids"])
        ids_retornados = {item["ordem_id"] for item in itens}
        posicoes = {item["posicao"] for item in itens}

        if len(itens) != 100:
            raise RuntimeError(f"Esperados 100 itens; recebidos {len(itens)}.")

        if ids_retornados != ids_esperados:
            raise RuntimeError("A sequência não contém exatamente as 100 ordens.")

        if posicoes != set(range(1, 101)):
            raise RuntimeError("As posições da sequência são inválidas.")

        if corpo["criado_por"] != usuario["id"]:
            raise RuntimeError("A sugestão não pertence ao Planejador autenticado.")

        if corpo["planejamento_id"] is not None or corpo["geracao"] is not None:
            raise RuntimeError("Metadados inesperados para uma sugestão independente.")

        soma_setups = sum(item["setup_minutos"] for item in itens)

        if soma_setups != corpo["tempo_setup_total_minutos"]:
            raise RuntimeError("O total de setup diverge dos itens.")

        print("HTTP 201 confirmado.")
        print(f"ID da sugestão: {corpo['id_sugestao']}")
        print(f"Ordens retornadas: {len(itens)}")
        print(f"Posições únicas: {len(posicoes)}")
        print(f"Setup total: {soma_setups} minutos")

        print("\n=== ENCERRAMENTO DA SESSÃO ===")

        logout = client.post("/api/auth/logout")

        if logout.status_code != 204:
            raise RuntimeError(
                f"Logout falhou: HTTP {logout.status_code}."
            )

        print("Logout aprovado.")

        total_sugestoes = connection.execute(
            text("SELECT COUNT(*) FROM sugestoes_planejamento")
        ).scalar_one()

        total_itens = connection.execute(
            text("SELECT COUNT(*) FROM itens_sugestao_planejamento")
        ).scalar_one()

        if total_sugestoes != 1 or total_itens != 100:
            raise RuntimeError(
                "Persistência temporária inesperada durante o smoke."
            )

        print("Persistência temporária: 1 sugestão e 100 itens.")

finally:
    app.dependency_overrides.clear()

    if transacao_externa.is_active:
        transacao_externa.rollback()

    connection.close()
    engine.dispose()


# Confirma que o rollback externo desfez inclusive login e logout.
engine = create_engine(url.set(drivername="postgresql+psycopg"))

with engine.connect() as db:
    sugestoes = db.execute(
        text("SELECT COUNT(*) FROM sugestoes_planejamento")
    ).scalar_one()

    itens = db.execute(
        text("SELECT COUNT(*) FROM itens_sugestao_planejamento")
    ).scalar_one()

    sessoes = db.execute(
        text("SELECT COUNT(*) FROM sessoes")
    ).scalar_one()

engine.dispose()

if sugestoes != 0 or itens != 0 or sessoes != 0:
    raise SystemExit(
        "ERRO: o smoke não deixou o banco limpo. "
        f"Sugestões={sugestoes}, itens={itens}, sessões={sessoes}."
    )

print("\nSmoke aprovado. Transação revertida; banco permanece limpo.")


