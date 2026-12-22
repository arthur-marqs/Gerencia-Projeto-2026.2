"""Prepara um PostgreSQL vazio driver07_test sem apagar dados existentes."""

import argparse
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

from sqlalchemy import create_engine, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session


BACKEND = Path(__file__).resolve().parents[3] / "backend"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out",
        type=Path,
        required=True,
        help="Caminho do manifesto JSON da massa criada.",
    )
    args = parser.parse_args()

    if args.out.exists():
        parser.error(
            "O arquivo de destino já existe. Use um novo diretório de evidências."
        )

    conexao = os.environ.get("DRIVER07_DATABASE_URL")
    if not conexao:
        parser.error("Defina DRIVER07_DATABASE_URL.")

    url = make_url(conexao)

    banco_teste = os.environ.get(
        "DRIVER07_TEST_DATABASE",
        "driver07_test",
    )

    if (
        url.get_backend_name() != "postgresql"
        or url.database != banco_teste
        or not url.username
    ):
        parser.error(
            f"Use exclusivamente um PostgreSQL chamado {banco_teste} "
            "com usuário definido."
        )

    senha = os.environ.get("DRIVER07_PASSWORD", "")
    if len(senha) < 8:
        parser.error(
            "DRIVER07_PASSWORD deve possuir pelo menos oito caracteres."
        )

    # A API e o Alembic utilizam estas variáveis de configuração.
    os.environ.update(
        {
            "DB_USER": url.username,
            "DB_PASSWORD": url.password or "",
            "DB_HOST": url.host or "localhost",
            "DB_PORT": str(url.port or 5432),
            "DB_NAME": url.database,
        }
    )

    sys.path.insert(0, str(BACKEND))

    from alembic import command
    from alembic.config import Config

    import app.models

    from app.core.security import hash_password
    from app.models.family import Family
    from app.models.maquina import Maquina
    from app.models.ordem_producao import OrdemProducao
    from app.models.perfil import Perfil
    from app.models.produto import Produto
    from app.models.tempo_setup_familia import TempoSetupFamilia
    from app.models.usuario import Usuario
    from app.models.produto_maquina import produto_maquina
    from app.models.usuario_perfil import usuario_perfil

    # Aplica o esquema completo antes de inserir os dados.
    configuracao = Config(str(BACKEND / "alembic.ini"))
    configuracao.set_main_option(
        "script_location",
        str(BACKEND / "migrations"),
    )
    command.upgrade(configuracao, "head")

    engine = create_engine(
        url.set(drivername="postgresql+psycopg"),
        pool_pre_ping=True,
    )

    conta_email = "driver07-planejador@example.com"

    familias = [
        {
            "id": uuid4(),
            "codigo": "FAM-A",
            "nome": "Família A - Driver07",
        },
        {
            "id": uuid4(),
            "codigo": "FAM-B",
            "nome": "Família B - Driver07",
        },
    ]

    maquinas = [
        {
            "id": uuid4(),
            "codigo": "D07-M01",
            "nome": "Máquina 01 - Driver07",
        },
        {
            "id": uuid4(),
            "codigo": "D07-M02",
            "nome": "Máquina 02 - Driver07",
        },
    ]

    # Cinco produtos por família: dez produtos ao todo.
    produtos = []
    for indice in range(10):
        familia = familias[0] if indice < 5 else familias[1]
        produtos.append(
            {
                "id": uuid4(),
                "codigo": f"D07-P{indice + 1:02d}",
                "nome": f"Produto Driver07 {indice + 1:02d}",
                "family_id": familia["id"],
            }
        )

    # Massa com prazos, prioridades e durações variadas para exercitar a US14.
    prioridades = ("Alta", "Média", "Baixa")
    hoje = date.today()

    ordens = []
    ordens_esperadas = []

    for indice in range(100):
        indice_familia = (indice // 2) % 2
        indice_produto = (indice // 4) % 5
        produto = produtos[indice_familia * 5 + indice_produto]
        familia = familias[indice_familia]
        ordem_id = uuid4()

        prazo = hoje + timedelta(days=1 + (indice % 14))
        prioridade = prioridades[indice % len(prioridades)]
        duracao = 30 + ((indice * 17) % 171)

        ordens.append(
            {
                "id_ordem": ordem_id,
                "codigo": f"D07-{indice + 1:03d}",
                "produto_id": produto["id"],
                "quantidade": Decimal("10.000"),
                "duracao_estimada_minutos": duracao,
                "prazo": prazo,
                "prioridade": prioridade,
                "criado_por": None,
            }
        )

        ordens_esperadas.append(
            {
                "ordem_id": str(ordem_id),
                "codigo": f"D07-{indice + 1:03d}",
                "produto_id": str(produto["id"]),
                "familia_id": str(familia["id"]),
                "prazo": prazo.isoformat(),
                "prioridade": prioridade,
                "duracao_estimada_minutos": duracao,
            }
        )
    # Os dois sentidos são cadastrados separadamente.
    setups = [
        {
            "origem": familias[0],
            "destino": familias[1],
            "minutos": 8,
        },
        {
            "origem": familias[1],
            "destino": familias[0],
            "minutos": 13,
        },
    ]

    args.out.parent.mkdir(parents=True, exist_ok=True)

    try:
        with Session(engine) as db, db.begin():
            # O banco não pode conter massa anterior ou dados de outra execução.
            # Os perfis são a única exceção, pois podem ser criados pelas migrations.
            for tabela in app.models.Usuario.metadata.sorted_tables:
                if tabela.name == "perfis":
                    continue

                quantidade = db.scalar(
                    select(func.count()).select_from(tabela)
                ) or 0

                if quantidade:
                    raise SystemExit(
                        f"Base não vazia: tabela '{tabela.name}' possui "
                        f"{quantidade} registro(s). Nenhum dado foi removido."
                    )

            perfis = dict(
                db.execute(
                    select(Perfil.codigo, Perfil.id_perfil)
                ).all()
            )

            if "PLANEJADOR" not in perfis:
                raise SystemExit(
                    "Perfil PLANEJADOR não encontrado após as migrations."
                )

            usuario_id = uuid4()

            db.execute(
                Usuario.__table__.insert().values(
                    id_usuario=usuario_id,
                    nome="Planejador Driver07",
                    email=conta_email,
                    senha_hash=hash_password(senha),
                    ativo=True,
                )
            )

            db.execute(
                usuario_perfil.insert().values(
                    id_usuario=usuario_id,
                    id_perfil=perfis["PLANEJADOR"],
                )
            )

            # Cadastro das duas famílias e das duas máquinas.
            db.execute(
                Family.__table__.insert(),
                [
                    {
                        "id": familia["id"],
                        "code": familia["codigo"],
                        "name": familia["nome"],
                        "is_active": True,
                    }
                    for familia in familias
                ],
            )

            db.execute(
                Maquina.__table__.insert(),
                [
                    {
                        "id_maquina": maquina["id"],
                        "codigo": maquina["codigo"],
                        "nome": maquina["nome"],
                        "ativo": True,
                    }
                    for maquina in maquinas
                ],
            )

            # Cadastro dos dez produtos associados às respectivas famílias.
            db.execute(
                Produto.__table__.insert(),
                [
                    {
                        "id_produto": produto["id"],
                        "codigo": produto["codigo"],
                        "nome": produto["nome"],
                        "unidade": "UN",
                        "family_id": produto["family_id"],
                        "ativo": True,
                    }
                    for produto in produtos
                ],
            )

            # Todos os produtos são compatíveis com as duas máquinas.
            db.execute(
                produto_maquina.insert(),
                [
                    {
                        "id_produto": produto["id"],
                        "id_maquina": maquina["id"],
                    }
                    for produto in produtos
                    for maquina in maquinas
                ],
            )

            # Cadastro dos setups direcionais A -> B e B -> A.
            db.execute(
                TempoSetupFamilia.__table__.insert(),
                [
                    {
                        "id_tempo_setup": uuid4(),
                        "familia_origem_id": setup["origem"]["id"],
                        "familia_destino_id": setup["destino"]["id"],
                        "tempo_setup_minutos": setup["minutos"],
                    }
                    for setup in setups
                ],
            )

            # Vincula todas as ordens ao usuário responsável pela massa.
            for ordem in ordens:
                ordem["criado_por"] = usuario_id

            db.execute(
                OrdemProducao.__table__.insert(),
                ordens,
            )

            # Conferência básica da massa ainda dentro da transação.
            total_ordens = db.scalar(
                select(func.count()).select_from(OrdemProducao)
            )
            total_produtos = db.scalar(
                select(func.count()).select_from(Produto)
            )
            total_familias = db.scalar(
                select(func.count()).select_from(Family)
            )
            total_maquinas = db.scalar(
                select(func.count()).select_from(Maquina)
            )

            if (
                total_ordens != 100
                or total_produtos != 10
                or total_familias != 2
                or total_maquinas != 2
            ):
                raise SystemExit(
                    "A conferência da massa falhou. A transação será revertida."
                )

        # Atualiza as estatísticas do PostgreSQL após a carga inicial.
        with engine.begin() as conexao_db:
            conexao_db.execute(text("ANALYZE"))

    finally:
        engine.dispose()

    manifesto = {
        "driver": "Driver07",
        "criado_em": datetime.now(timezone.utc).isoformat(),
        "ordens": 100,
        "produtos": 10,
        "familias": 2,
        "maquinas": 2,
        "conta": {
            "email": conta_email,
        },
        "familias_dados": [
            {
                "id": str(familia["id"]),
                "codigo": familia["codigo"],
            }
            for familia in familias
        ],
        "maquinas_dados": [
            {
                "id_maquina": str(maquina["id"]),
                "codigo": maquina["codigo"],
            }
            for maquina in maquinas
        ],
        "produtos_dados": [
            {
                "id": str(produto["id"]),
                "codigo": produto["codigo"],
                "family_id": str(produto["family_id"]),
            }
            for produto in produtos
        ],
        "ordens_ids": [
            str(ordem["id_ordem"])
            for ordem in ordens
        ],
        "ordens_esperadas": ordens_esperadas,
        "setups": [
            {
                "origem": setup["origem"]["codigo"],
                "destino": setup["destino"]["codigo"],
                "tempo_setup_minutos": setup["minutos"],
            }
            for setup in setups
        ],
    }

    args.out.write_text(
        json.dumps(manifesto, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    print("Massa do Driver07 preparada com sucesso.")
    print(f"Banco: {banco_teste}")
    print("Usuário: 1 Planejador")
    print("Famílias: 2")
    print("Máquinas: 2")
    print("Produtos: 10")
    print("Ordens pendentes: 100")
    print("Setups direcionais: 2")
    print(f"Manifesto: {args.out}")


if __name__ == "__main__":
    main()

