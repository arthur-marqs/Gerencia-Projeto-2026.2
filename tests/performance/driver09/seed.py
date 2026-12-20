"""Prepara uma base local exclusiva do Driver09 sem remover nenhum registro."""
import getpass
import json
import os
import sys
from datetime import date
from pathlib import Path
from uuid import UUID

from massa import BANCO, criar_massa

RAIZ = Path(__file__).resolve().parents[3]
BACKEND = RAIZ / "backend"
MANIFESTO = RAIZ / ".tmp" / "driver09" / "massa.json"


def exigir_base_vazia(conexao, metadata):
    from sqlalchemy import MetaData, Table, inspect, select, text

    if conexao.scalar(text("SELECT current_database()")) != BANCO:
        raise SystemExit("Banco incorreto. Preparação cancelada.")
    for nome in inspect(conexao).get_table_names(schema="public"):
        if nome in {"alembic_version", "perfis"}:
            continue
        if nome not in metadata.tables:
            raise SystemExit(f"Tabela desconhecida: {nome}. Preparação cancelada.")
        tabela = Table(nome, MetaData(), schema="public", autoload_with=conexao)
        if conexao.execute(select(1).select_from(tabela).limit(1)).first() is not None:
            raise SystemExit(f"Base não vazia: {nome}. Nenhum registro foi removido.")


def popular(db, massa, senha):
    from sqlalchemy import select
    from app.core.security import hash_password
    from app.models import (
        AprovacaoPlanejamento, Family, ItemAprovacaoPlanejamento, ItemPlanejamento,
        Maquina, OrdemProducao, Perfil, Planejamento, Produto, Usuario,
        produto_maquina, usuario_perfil,
    )

    perfis = dict(db.execute(select(Perfil.codigo, Perfil.id_perfil)).all())
    if not {"PLANEJADOR", "OPERADOR"} <= perfis.keys():
        raise SystemExit("Perfis necessários não encontrados após as migrations.")
    for conta in massa["contas"]:
        uid = UUID(conta["usuario_id"])
        db.execute(Usuario.__table__.insert().values(
            id_usuario=uid, nome=f"Driver09 {conta['email'].split('@')[0]}",
            email=conta["email"], senha_hash=hash_password(senha), ativo=True,
        ))
        db.execute(usuario_perfil.insert().values(
            id_usuario=uid, id_perfil=perfis[conta["perfil"]],
        ))

    autor = UUID(massa["contas"][0]["usuario_id"])
    familia, produto = UUID(massa["familia_id"]), UUID(massa["produto_id"])
    db.execute(Family.__table__.insert().values(
        id=familia, code="D09-F", name="Família sintética Driver09",
    ))
    db.execute(Produto.__table__.insert().values(
        id_produto=produto, codigo="D09-P", nome="Produto sintético Driver09",
        unidade="UN", family_id=familia, ativo=True,
    ))
    for conta in massa["contas"]:
        if conta["perfil"] != "OPERADOR":
            continue
        maquina = UUID(conta["maquina_id"])
        plano = UUID(conta["planejamento_id"])
        aprovacao = UUID(conta["aprovacao_id"])
        nome = f"Driver09 {conta['codigo_maquina']}"
        db.execute(Maquina.__table__.insert().values(
            id_maquina=maquina, codigo=conta["codigo_maquina"], nome=nome, ativo=True,
        ))
        db.execute(produto_maquina.insert().values(id_produto=produto, id_maquina=maquina))
        ordens = conta["ordens_smoke"] + conta["ordens_carga"]
        db.execute(OrdemProducao.__table__.insert(), [
            {"id_ordem": UUID(ordem["ordem_id"]), "codigo": ordem["codigo"],
             "produto_id": produto, "quantidade": 10, "criado_por": autor,
             "duracao_estimada_minutos": 30, "prazo": date.fromisoformat(massa["prazo"]),
             "prioridade": "Média", "status": "PENDENTE"}
            for ordem in ordens
        ])
        db.execute(Planejamento.__table__.insert().values(
            id_planejamento=plano, nome=nome, criado_por=autor,
        ))
        db.execute(AprovacaoPlanejamento.__table__.insert().values(
            id_aprovacao=aprovacao, planejamento_id=plano, nome=nome,
            aprovado_por=autor, tempo_setup_previsto_minutos=0,
        ))
        db.execute(ItemPlanejamento.__table__.insert(), [
            {"planejamento_id": plano, "ordem_id": UUID(ordem["ordem_id"]),
             "maquina_id": maquina, "posicao": ordem["posicao"]}
            for ordem in ordens
        ])
        db.execute(ItemAprovacaoPlanejamento.__table__.insert(), [
            {"aprovacao_id": aprovacao, "ordem_id": UUID(ordem["ordem_id"]),
             "maquina_id": maquina, "posicao": ordem["posicao"]}
            for ordem in ordens
        ])


def main():
    if MANIFESTO.exists():
        raise SystemExit("Manifesto já existe. Preserve a execução anterior; não sobrescreva a massa.")
    senha = getpass.getpass("Defina uma senha exclusiva para as contas sintéticas do Driver09: ")
    if not 8 <= len(senha) <= 128:
        raise SystemExit("A senha sintética precisa ter entre 8 e 128 caracteres.")
    if senha != getpass.getpass("Confirme a senha sintética: "):
        raise SystemExit("Confirmação diferente. Nenhum registro foi alterado.")

    # A configuração do backend conhece as credenciais locais, mas o nome do
    # banco é fixado neste processo antes de importar settings/Alembic.
    sys.path.insert(0, str(BACKEND))
    os.chdir(BACKEND)
    os.environ["DB_NAME"] = BANCO
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import create_engine, func, select, text
    from sqlalchemy.engine import URL
    from sqlalchemy.orm import Session
    import app.models
    from app.core.config import settings
    from app.db.base import Base

    if settings.db_host not in ("localhost", "127.0.0.1", "::1") or settings.db_name != BANCO:
        raise SystemExit("Somente o banco dedicado local é permitido pelo preparador.")
    url = URL.create("postgresql+psycopg", username=settings.db_user,
                     password=settings.db_password, host=settings.db_host,
                     port=settings.db_port, database=BANCO)
    engine = create_engine(url, hide_parameters=True)
    massa = criar_massa()
    # Testa se o diretório privado de saída pode ser gravado antes de alterar o banco.
    MANIFESTO.parent.mkdir(parents=True, exist_ok=True)
    temporario = MANIFESTO.with_suffix(".preparo")
    try:
        with temporario.open("x", encoding="utf-8") as arquivo:
            json.dump(massa, arquivo, ensure_ascii=False, indent=2)
            arquivo.write("\n")
    except FileExistsError:
        raise SystemExit("Preparação anterior encontrada. Não sobrescreva o arquivo.")

    gravado = False
    try:
        with engine.connect() as conexao:
            exigir_base_vazia(conexao, Base.metadata)

        cfg = Config(str(BACKEND / "alembic.ini"))
        cfg.set_main_option("script_location", str(BACKEND / "migrations"))
        command.upgrade(cfg, "head")
        with Session(engine) as db, db.begin():
            exigir_base_vazia(db.connection(), Base.metadata)
            popular(db, massa, senha)
            for modelo, esperado in (
                (app.models.Usuario, massa["usuarios_simultaneos"]),
                (app.models.OrdemProducao, massa["total_ordens"]),
                (app.models.ItemAprovacaoPlanejamento, massa["total_ordens"]),
                (app.models.AprovacaoPlanejamento, 10),
                (app.models.Maquina, 10),
            ):
                real = db.scalar(select(func.count()).select_from(modelo))
                if real != esperado:
                    raise RuntimeError(f"Contagem inválida de {modelo.__tablename__}: {real} != {esperado}")
        gravado = True
        # Depois do commit, preserve o manifesto mesmo se ANALYZE falhar.
        temporario.rename(MANIFESTO)
        with engine.begin() as conexao:
            conexao.execute(text("ANALYZE"))
    finally:
        engine.dispose()
        if not gravado:
            temporario.unlink(missing_ok=True)

    print(f"Banco: {BANCO}")
    print(f"Contas: {massa['usuarios_simultaneos']} (10 planejadores e 10 operadores)")
    print(f"Ordens: {massa['total_ordens']} (2.000 para carga, 5 reservadas para smoke)")
    print("10 máquinas compatíveis, 10 planejamentos e 10 aprovações.")
    print("Manifesto privado: .tmp/driver09/massa.json")


if __name__ == "__main__":
    main()
