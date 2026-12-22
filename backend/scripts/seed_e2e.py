"""Fixtures de aceite para Cypress. Recusa qualquer banco sem sufixo _e2e_test.

Uso: E2E_DATABASE_URL=... python -m scripts.seed_e2e [modo]
Não é importado pela aplicação nem expõe endpoints de preparação de dados.
"""
import contextlib
import io
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone
from unittest.mock import patch

from sqlalchemy import create_engine, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError
from sqlalchemy.orm import sessionmaker

from app.db.base import Base
import app.models  # noqa: F401 — registra os modelos para a limpeza das fixtures
from app.core.security import hash_password
from app.models.aprovacao_planejamento import AprovacaoPlanejamento, ItemAprovacaoPlanejamento
from app.models.item_planejamento import ItemPlanejamento
from app.models.ordem_producao import OrdemProducao
from app.models.perfil import Perfil
from app.models.planejamento import Planejamento
from app.models.produto import Produto
from app.models.sugestao_planejamento import ItemSugestaoPlanejamento, SugestaoPlanejamento
from app.models.usuario import Usuario
from app.models.usuario_perfil import usuario_perfil
from app.models.maquina import Maquina

from app.models.family import Family
from app.models.tempo_setup_familia import TempoSetupFamilia

SENHA = 'SenhaE2E!2026'
CONTAS = {
    'admin': ('Administrador E2E', 'admin.e2e@example.com', ['ADMINISTRADOR', 'PLANEJADOR']),
    'ana': ('Ana E2E', 'ana.e2e@example.com', ['PLANEJADOR']),
    'operador': ('Operador E2E', 'operador.e2e@example.com', ['OPERADOR']),
    'inativo': ('Inativo E2E', 'inativo.e2e@example.com', ['OPERADOR']),
    'exclusao': ('Conta Exclusão E2E', 'exclusao.e2e@example.com', ['OPERADOR']),
    'autor_ordem': ('Autor Ordem E2E', 'autor.ordem.e2e@example.com', ['PLANEJADOR']),
    'autor_plano': ('Autor Plano E2E', 'autor.plano.e2e@example.com', ['PLANEJADOR']),
}



def preparar_ordens_sugestao(db, planejador_id):
    familias = {
        codigo: Family(code=codigo, name=f'Família {codigo}')
        for codigo in ('A', 'B')
    }
    db.add_all(familias.values())

    maquina = Maquina(codigo='M01', nome='Máquina M01', ativo=True)
    db.add(maquina)

    ordens = {}

    for codigo, familia in [
        ('OP01', 'A'),
        ('OP02', 'B'),
        ('OP03', 'A'),
        ('OP04', 'A'),
        ('OP05', None),
    ]:
        produto = Produto(
            codigo=f'PROD-{codigo}',
            nome=f'Produto {codigo}',
            unidade='UN',
            family=familias.get(familia),
            maquinas_compativeis=[maquina],
        )

        ordem = OrdemProducao(
            codigo=codigo,
            produto=produto,
            quantidade=10,
            criado_por=planejador_id,
        )

        db.add(ordem)
        ordens[codigo] = ordem

    db.flush()

    return {
        'familias': {
            codigo: str(familia.id)
            for codigo, familia in familias.items()
        },
        'maquinas': {
            'M01': str(maquina.id_maquina),
        },
        'ordens': {
            codigo: {
                'id': str(ordem.id_ordem),
                'produto_id': str(ordem.produto_id),
            }
            for codigo, ordem in ordens.items()
        },
    }


def preparar_programacao(db, usuarios):
    produto = Produto(codigo='PROD-US18', nome='Produto US18', unidade='UN')
    db.add(produto)
    db.flush()
    publicadas = []
    for indice, quantidade in enumerate((101, 3)):
        ordens = [OrdemProducao(
            codigo=f'US18-{indice}-{quantidade - posicao:03}', produto_id=produto.id_produto,
            quantidade=10, criado_por=usuarios['ana']['id'],
        ) for posicao in range(quantidade)]
        plano = Planejamento(nome=f'Programação US18 - {quantidade} ordens', criado_por=usuarios['ana']['id'],
                             itens=[ItemPlanejamento(ordem=ordem, posicao=i + 1) for i, ordem in enumerate(ordens)])
        db.add(plano)
        db.flush()
        aprovada = AprovacaoPlanejamento(
            planejamento_id=plano.id_planejamento, nome=plano.nome, aprovado_por=usuarios['ana']['id'],
            aprovado_em=datetime.now(timezone.utc) - timedelta(minutes=indice),
            itens=[ItemAprovacaoPlanejamento(ordem=ordem, posicao=i + 1) for i, ordem in enumerate(ordens)],
        )
        db.add(aprovada)
        db.flush()
        # Estados posteriores à aprovação; a consulta deve ler o estado corrente da ordem.
        agora = datetime.now(timezone.utc)
        ordens[0].status = 'EM_EXECUCAO'
        ordens[0].iniciado_em = agora - timedelta(minutes=20)
        ordens[1].status = 'CONCLUIDA'
        ordens[1].iniciado_em = agora - timedelta(minutes=15)
        ordens[1].concluido_em = agora - timedelta(minutes=5)
        publicadas.append({'id': str(aprovada.id_aprovacao), 'codigos': [ordem.codigo for ordem in ordens]})
    db.add(Planejamento(nome='Plano ainda não aprovado US18', criado_por=usuarios['ana']['id']))
    return {'usuarios': usuarios, 'aprovacoes': publicadas}



def preparar_indicadores(db, usuarios, *, somente_legado_valido=False):
    """Histórico determinístico (dias distintos) + uma ordem atrasada em execução."""
    autor = usuarios['ana']['id']
    dia10 = datetime(2024, 6, 10, 12, tzinfo=timezone.utc)
    dia11 = dia10 + timedelta(days=1)
    maquina = Maquina(codigo='M-US25', nome='Máquina US25', ativo=True)
    familia_a = Family(code='US25-A', name='Família A US25')
    familia_b = Family(code='US25-B', name='Família B US25')
    produto_a = Produto(codigo='US25-A', nome='Produto A US25', unidade='UN',
                        family=familia_a, maquinas_compativeis=[maquina])
    produto_b = Produto(codigo='US25-B', nome='Produto B US25', unidade='UN',
                        family=familia_b, maquinas_compativeis=[maquina])
    db.add_all([produto_a, produto_b])
    db.flush()
    db.add_all([
        TempoSetupFamilia(familia_origem_id=familia_a.id, familia_destino_id=familia_b.id,
                         tempo_setup_minutos=20),
        TempoSetupFamilia(familia_origem_id=familia_b.id, familia_destino_id=familia_a.id,
                         tempo_setup_minutos=30),
    ])
    # A ordem no limite conta como pontual. A concluída sem prazo conta no
    # total, não no denominador. O histórico independe da data da execução do teste.
    ordens = []
    for codigo, produto, prazo, conclusao in [
        ('US25-PONTUAL', produto_a, date(2024, 6, 10), dia10 + timedelta(hours=2)),
        ('US25-ATRASADA', produto_b, date(2024, 6, 10), dia11 + timedelta(hours=3)),
        ('US25-SEM-PRAZO', produto_a, None, dia11 + timedelta(hours=2)),
    ]:
        ordens.append(OrdemProducao(
            codigo=codigo, produto=produto, quantidade=10, criado_por=autor,
            duracao_estimada_minutos=10, criado_em=dia10 - timedelta(hours=2),
            prazo=prazo, status='CONCLUIDA', iniciado_em=conclusao - timedelta(minutes=10),
            concluido_em=conclusao,
        ))
    plano = Planejamento(
        nome='US25 - histórico completo', criado_por=autor, criado_em=dia10,
        itens=[ItemPlanejamento(ordem=o, maquina=maquina, posicao=i + 1)
               for i, o in enumerate(ordens)],
    )
    db.add(plano)
    db.flush()
    sugestao = SugestaoPlanejamento(
        planejamento_id=plano.id_planejamento, geracao=1, assinatura='a' * 64,
        criado_por=autor, criado_em=dia10, tempo_setup_original_minutos=50,
        tempo_setup_manual_minutos=50, tempo_setup_total_minutos=20,
        itens=[ItemSugestaoPlanejamento(
            ordem=ordens[j], maquina=maquina, posicao=i + 1, posicao_original=j + 1,
            setup_minutos=20 if i == 2 else 0,
        ) for i, j in enumerate((0, 2, 1))],
    )
    db.add(sugestao)
    db.flush()
    db.add(AprovacaoPlanejamento(
        sugestao_id=sugestao.id_sugestao, nome=plano.nome, aprovado_por=autor,
        aprovado_em=dia10, tempo_setup_previsto_minutos=20,
        itens=[ItemAprovacaoPlanejamento(ordem=ordens[j], maquina=maquina, posicao=i + 1)
               for i, j in enumerate((0, 2, 1))],
    ))

    if somente_legado_valido:
        # Simula as colunas nulas resultantes da migração de uma comparação
        # válida. O Pytest testa separadamente o DDL real da revisão.
        from app.services.vinculos_planejamento import assinatura_plano

        sugestao.assinatura = assinatura_plano(db, plano.id_planejamento)
        sugestao.tempo_setup_manual_minutos = None
        db.flush()
        db.execute(AprovacaoPlanejamento.__table__.update()
                   .where(AprovacaoPlanejamento.sugestao_id == sugestao.id_sugestao)
                   .values(tempo_setup_previsto_minutos=None))
        # Ordens pendentes distintas, para aprovar manualmente pelo backend no Cypress.
        pendentes = {}
        for i, produto in enumerate((produto_a, produto_b, produto_a), start=1):
            codigo = f'US25-DIRETA-{i}'
            ordem = OrdemProducao(codigo=codigo, produto=produto, quantidade=10, criado_por=autor)
            db.add(ordem)
            db.flush()
            pendentes[codigo] = {'id': str(ordem.id_ordem)}
        return {
            'usuarios': usuarios,
            'planejamento_id': str(plano.id_planejamento),
            'maquinas': {'M01': str(maquina.id_maquina)},
            'ordens': pendentes,
        }

    # Registro anterior à US25: sugestão conhecida, previsão manual e aprovação
    # manual não registradas. A ordem em execução só entra nos indicadores de
    # prazo quando a API de finalização registra a conclusão efetiva.
    em_execucao = OrdemProducao(
        codigo='US25-EM-EXECUCAO', produto=produto_a, quantidade=10, criado_por=autor,
        duracao_estimada_minutos=10, criado_em=dia11,
        prazo=date(2024, 6, 11), status='EM_EXECUCAO',
        iniciado_em=datetime.now(timezone.utc) - timedelta(minutes=15),
    )
    legado = Planejamento(
        nome='US25 - histórico legado', criado_por=autor, criado_em=dia11,
        itens=[ItemPlanejamento(ordem=em_execucao, maquina=maquina, posicao=1)],
    )
    db.add(legado)
    db.flush()
    db.add(SugestaoPlanejamento(
        planejamento_id=legado.id_planejamento, geracao=1, assinatura='b' * 64,
        criado_por=autor, criado_em=dia11, tempo_setup_original_minutos=0,
        tempo_setup_total_minutos=0, tempo_setup_manual_minutos=None,
        itens=[ItemSugestaoPlanejamento(ordem=em_execucao, maquina=maquina,
                                        posicao=1, posicao_original=1, setup_minutos=0)],
    ))
    db.add(AprovacaoPlanejamento(
        planejamento_id=legado.id_planejamento, nome=legado.nome, aprovado_por=autor,
        aprovado_em=dia11, tempo_setup_previsto_minutos=None,
        itens=[ItemAprovacaoPlanejamento(ordem=em_execucao, maquina=maquina, posicao=1)],
    ))
    db.flush()
    return {'usuarios': usuarios, 'ordem_em_execucao_id': str(em_execucao.id_ordem)}


def preparar(modo):
    valor = os.environ.get('E2E_DATABASE_URL', '')
    if not valor:
        raise SystemExit('Defina E2E_DATABASE_URL para um banco exclusivo terminado em _e2e_test.')
    try:
        url = make_url(valor)
    except ArgumentError:
        raise SystemExit('E2E_DATABASE_URL deve ser uma URL SQLAlchemy válida.') from None
    if url.get_backend_name() != 'postgresql' or not (url.database or '').endswith('_e2e_test'):
        raise SystemExit('Preparação recusada: use PostgreSQL com banco terminado em _e2e_test.')
    engine = create_engine(url.set(drivername='postgresql+psycopg'))
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    try:
        if modo == 'inspecionar-controle-acesso':
            # Apenas dados de negócio, sem hashes de senha ou tokens de sessão.
            with factory() as db:
                consultas = {
                    'produtos': select(Produto.__table__).order_by(Produto.id_produto),
                    'ordens': select(OrdemProducao.__table__).order_by(OrdemProducao.id_ordem),
                    'aprovacoes': select(AprovacaoPlanejamento.__table__).order_by(AprovacaoPlanejamento.id_aprovacao),
                    'itens_aprovados': select(ItemAprovacaoPlanejamento.__table__).order_by(ItemAprovacaoPlanejamento.ordem_id),
                    'usuarios': select(Usuario.id_usuario, Usuario.nome, Usuario.email, Usuario.ativo)
                    .order_by(Usuario.id_usuario),
                    'perfis': select(usuario_perfil).order_by(usuario_perfil.c.id_usuario, usuario_perfil.c.id_perfil),
                }
                return json.loads(json.dumps({
                    chave: [dict(linha) for linha in db.execute(consulta).mappings()]
                    for chave, consulta in consultas.items()
                }, default=str))
        if modo == 'inspecionar-sugestoes':
            with factory() as db:
                return {
                    'sugestoes': db.scalar(select(func.count()).select_from(SugestaoPlanejamento)),
                    'itens': db.scalar(select(func.count()).select_from(ItemSugestaoPlanejamento)),
                }
        if modo == 'inspecionar':
            with factory() as db:
                usuarios = [
                    {'id': str(u.id_usuario), 'nome': u.nome, 'email': u.email, 'ativo': u.ativo,
                     'perfis': list(db.scalars(select(Perfil.codigo).join(usuario_perfil)
                                 .where(usuario_perfil.c.id_usuario == u.id_usuario).order_by(Perfil.codigo)))}
                    for u in db.scalars(select(Usuario).order_by(Usuario.email))
                ]
                ordem = db.scalar(select(OrdemProducao).where(OrdemProducao.codigo == 'OP-E2E'))
                plano = db.scalar(select(Planejamento).where(Planejamento.nome == 'Plano E2E'))
                return {'usuarios': usuarios,
                        'ordem': {'id': str(ordem.id_ordem), 'criado_por': str(ordem.criado_por)} if ordem else None,
                        'plano': {'id': str(plano.id_planejamento), 'criado_por': str(plano.criado_por)} if plano else None}
        if modo == 'bootstrap':
            from scripts import create_initial_user
            saida = io.StringIO()
            respostas = ['Administrador E2E', 'admin.e2e@example.com', 'ADMINISTRADOR, PLANEJADOR']
            with patch('builtins.input', side_effect=respostas), \
                    patch.object(create_initial_user, 'getpass', return_value=SENHA), \
                    patch.object(create_initial_user, 'SessionLocal', factory), \
                    contextlib.redirect_stdout(saida):
                create_initial_user.main()
            return {'mensagem': saida.getvalue().strip()}

        with factory.begin() as db:
            tabelas = ', '.join(f'"{tabela.name}"' for tabela in Base.metadata.sorted_tables
                                if tabela.name != 'perfis')
            db.execute(text(f'TRUNCATE TABLE {tabelas} CASCADE'))
            perfis = {perfil.codigo: perfil.id_perfil for perfil in db.scalars(select(Perfil))}
            if not {'ADMINISTRADOR', 'PLANEJADOR', 'OPERADOR'} <= perfis.keys():
                raise SystemExit('Aplique alembic upgrade head no banco E2E antes de preparar os dados.')
            if modo == 'vazio':
                return {'usuarios': {}}
            senha_hash = hash_password(SENHA)
            usuarios = {}
            contas = dict(CONTAS)
            if modo == 'controle-acesso':
                contas['admin_exclusivo'] = (
                    'Administrador Exclusivo E2E', 'admin.exclusivo.e2e@example.com', ['ADMINISTRADOR']
                )
            if modo in {'programacao', 'programacao-vazia', 'indicadores'}:
                contas['admin_exclusivo'] = ('Administrador Exclusivo E2E', 'admin.exclusivo.e2e@example.com', ['ADMINISTRADOR'])
            for chave, (nome, email, codigos) in contas.items():
                usuario = Usuario(nome=nome, email=email, senha_hash=senha_hash, ativo=chave != 'inativo')
                db.add(usuario)
                db.flush()
                db.execute(usuario_perfil.insert(), [
                    {'id_usuario': usuario.id_usuario, 'id_perfil': perfis[codigo]} for codigo in codigos
                ])
                usuarios[chave] = {'id': str(usuario.id_usuario), 'nome': nome, 'email': email,
                                   'perfis': codigos, 'ativo': usuario.ativo}
            if modo == 'sugestao':
                return {'usuarios': usuarios, **preparar_ordens_sugestao(db, usuarios['ana']['id'])}
            if modo in {'indicadores', 'indicadores-legado-valido'}:
                return preparar_indicadores(db, usuarios, somente_legado_valido=modo == 'indicadores-legado-valido')
            if modo == 'programacao':
                return preparar_programacao(db, usuarios)
            if modo == 'programacao-vazia':
                return {'usuarios': usuarios, 'aprovacoes': []}

            produto = Produto(codigo='PROD-E2E', nome='Produto E2E', unidade='UN')
            db.add(produto)
            db.flush()
            ordem = OrdemProducao(codigo='OP-E2E', produto_id=produto.id_produto, quantidade=10,
                                  criado_por=usuarios['autor_ordem']['id'])
            if modo == 'prazo-prioridade':
                db.add(ordem)
                db.flush()
                return {
                    'usuarios': usuarios,
                    'ordem_id': str(ordem.id_ordem),
                    'hoje': date.today().isoformat(),
                }
            plano = Planejamento(nome='Plano E2E', criado_por=usuarios['autor_plano']['id'])
            db.add_all([ordem, plano])
            db.flush()
            if modo in {'matriz', 'matriz-vazia'}:
                familia_a = Family(
                    code='FAM-A',
                    name='Família A',
                    description='Família A para testes da matriz de setup.',
                )
                familia_b = Family(
                    code='FAM-B',
                    name='Família B',
                    description='Família B para testes da matriz de setup.',
                )

                db.add_all([familia_a, familia_b])
                db.flush()

                if modo == 'matriz':
                    db.add_all([
                        TempoSetupFamilia(
                            familia_origem_id=familia_a.id,
                            familia_destino_id=familia_b.id,
                            tempo_setup_minutos=30,
                        ),
                        TempoSetupFamilia(
                            familia_origem_id=familia_b.id,
                            familia_destino_id=familia_a.id,
                            tempo_setup_minutos=75,
                        ),
                    ])
            db.add(ItemPlanejamento(ordem_id=ordem.id_ordem, planejamento_id=plano.id_planejamento, posicao=1))
            return {'usuarios': usuarios, 'ordem_id': str(ordem.id_ordem),
                    'planejamento_id': str(plano.id_planejamento)}
    finally:
        engine.dispose()


if __name__ == '__main__':
    modo = sys.argv[1] if len(sys.argv) > 1 else 'normal'
    if modo not in {
        'normal',
        'vazio',
        'bootstrap',
        'inspecionar',
        'matriz',
        'matriz-vazia',
        'sugestao',
        'inspecionar-sugestoes',
        'controle-acesso',
        'inspecionar-controle-acesso',
        'programacao',
        'programacao-vazia',
        'prazo-prioridade',
        'indicadores',
        'indicadores-legado-valido',
    }:
        raise SystemExit(
            'Modo inválido. Use normal, vazio, bootstrap, inspecionar, matriz, matriz-vazia, '
            'sugestao, inspecionar-sugestoes, controle-acesso, inspecionar-controle-acesso, '
            'programacao, programacao-vazia, prazo-prioridade, indicadores ou indicadores-legado-valido.'
        )
    print(json.dumps(preparar(modo), ensure_ascii=True))
