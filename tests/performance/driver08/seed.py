"""Prepara um PostgreSQL vazio driver08_test sem apagar dados existentes."""
import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from sqlalchemy import create_engine, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

BACKEND = Path(__file__).resolve().parents[3] / "backend"
sys.path.insert(0, str(BACKEND))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="Manifesto da massa para o k6")
    args = parser.parse_args()
    if args.out.exists():
        parser.error("O arquivo de destino já existe. Use um novo diretório de evidências.")
    url = make_url(os.environ["DRIVER08_DATABASE_URL"])
    if url.get_backend_name() != "postgresql" or url.database != "driver08_test":
        parser.error("Use exclusivamente um PostgreSQL descartável chamado driver08_test.")
    senha = os.environ["DRIVER08_PASSWORD"]
    if len(senha) < 8:
        parser.error("DRIVER08_PASSWORD deve ter pelo menos oito caracteres.")
    for chave, valor in {
        "DB_USER": url.username, "DB_PASSWORD": url.password, "DB_HOST": url.host or "localhost",
        "DB_PORT": str(url.port or 5432), "DB_NAME": url.database,
    }.items():
        os.environ[chave] = valor or ""

    from alembic import command
    from alembic.config import Config
    import app.models  # noqa: F401
    from app.core.security import hash_password
    from app.models.aprovacao_planejamento import AprovacaoPlanejamento, ItemAprovacaoPlanejamento
    from app.models.item_planejamento import ItemPlanejamento
    from app.models.ordem_producao import OrdemProducao
    from app.models.perfil import Perfil
    from app.models.planejamento import Planejamento
    from app.models.produto import Produto
    from app.models.usuario import Usuario
    from app.models.usuario_perfil import usuario_perfil

    args.out.parent.mkdir(parents=True, exist_ok=True)
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    command.upgrade(config, "head")
    engine = create_engine(url.set(drivername="postgresql+psycopg"))
    contas = []
    esperados = []
    aprovacao_id, plano_id, produto_id = uuid4(), uuid4(), uuid4()
    with Session(engine) as db, db.begin():
        # As migrations podem inserir os perfis; o restante da base precisa estar vazio.
        for tabela in app.models.Usuario.metadata.sorted_tables:
            if tabela.name not in {"perfis"} and db.scalar(select(func.count()).select_from(tabela)):
                raise SystemExit(f"Base não vazia: {tabela.name}. Nenhum dado foi removido.")
        perfis = dict(db.execute(select(Perfil.codigo, Perfil.id_perfil)).all())
        senha_hash = hash_password(senha)
        for i in range(31):
            perfil = "PLANEJADOR" if i == 30 else "OPERADOR"
            usuario_id = uuid4()
            email = f"driver08-{i + 1}@example.com"
            db.execute(Usuario.__table__.insert().values(
                id_usuario=usuario_id, nome=f"Driver08 {perfil} {i + 1}", email=email,
                senha_hash=senha_hash, ativo=True,
            ))
            db.execute(usuario_perfil.insert().values(id_usuario=usuario_id, id_perfil=perfis[perfil]))
            if perfil == "OPERADOR":
                contas.append({"email": email})
        autor_id = usuario_id
        db.execute(Produto.__table__.insert().values(
            id_produto=produto_id, codigo="D08-P", nome="Produto Driver08", unidade="UN",
        ))
        ordens = [{
            "id_ordem": uuid4(), "codigo": f"D08-{10000 - i:05}", "produto_id": produto_id,
            "quantidade": 10, "criado_por": autor_id,
        } for i in range(10000)]
        db.execute(OrdemProducao.__table__.insert(), ordens)
        db.execute(Planejamento.__table__.insert().values(
            id_planejamento=plano_id, nome="Driver08: sequência de 500 ordens", criado_por=autor_id,
        ))
        db.execute(AprovacaoPlanejamento.__table__.insert().values(
            id_aprovacao=aprovacao_id, planejamento_id=plano_id,
            nome="Driver08: sequência de 500 ordens", aprovado_por=autor_id,
        ))
        db.execute(ItemPlanejamento.__table__.insert(), [
            {"planejamento_id": plano_id, "ordem_id": ordem["id_ordem"], "posicao": i + 1}
            for i, ordem in enumerate(ordens[:500])
        ])
        db.execute(ItemAprovacaoPlanejamento.__table__.insert(), [
            {"aprovacao_id": aprovacao_id, "ordem_id": ordem["id_ordem"], "posicao": i + 1}
            for i, ordem in enumerate(ordens[:500])
        ])
        esperados = [{
            "ordem_id": str(ordem["id_ordem"]), "codigo_ordem": ordem["codigo"], "posicao": i + 1,
            "maquina_id": None, "codigo_maquina": None, "status_ordem": "PENDENTE",
            "iniciado_em": None, "concluido_em": None,
        } for i, ordem in enumerate(ordens[:500])]
    with engine.begin() as db:
        db.execute(text("ANALYZE"))
    engine.dispose()
    massa = {
        "criado_em": datetime.now(timezone.utc).isoformat(), "ordens": 10000,
        "ordens_aprovadas": 500, "usuarios_simultaneos": 30, "tamanho_pagina": 50,
        "aprovacao_id": str(aprovacao_id), "ausente_id": str(uuid4()),
        "contas": contas, "itens_esperados": esperados,
    }
    args.out.write_text(json.dumps(massa, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Massa preparada: 10.000 ordens, 500 aprovadas, 30 operadores. Manifesto: {args.out}")


if __name__ == "__main__":
    main()
