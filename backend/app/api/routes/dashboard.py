"""Resumo somente de leitura; o servidor decide quais blocos o perfil pode consultar."""
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.aprovacao_planejamento import AprovacaoPlanejamento, ItemAprovacaoPlanejamento
from app.models.family import Family
from app.models.item_planejamento import ItemPlanejamento
from app.models.maquina import Maquina
from app.models.ordem_producao import OrdemProducao
from app.models.perfil import Perfil
from app.models.planejamento import Planejamento
from app.models.produto import Produto
from app.models.produto_maquina import produto_maquina
from app.models.sugestao_planejamento import SugestaoPlanejamento
from app.models.usuario import Usuario
from app.models.usuario_perfil import usuario_perfil

router = APIRouter()
FUSO = timezone(timedelta(hours=-3))
EM_EXECUCAO = OrdemProducao.status.in_(["EM_EXECUCAO", "EM_PRODUCAO"])
PENDENTE = OrdemProducao.status == "PENDENTE"
CONCLUIDA = OrdemProducao.status == "CONCLUIDA"


def contagem(condicao):
    return func.count().filter(condicao)


def estados():
    return (func.count(), contagem(PENDENTE), contagem(EM_EXECUCAO), contagem(CONCLUIDA))


def resumo_estados(linha):
    return dict(zip(("total", "pendentes", "em_execucao", "concluidas"), linha))


def janela(agora, periodo):
    if periodo == "todos":
        return None
    dias = {"hoje": 1, "7": 7, "30": 30}[periodo]
    return (agora.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=dias - 1))


def filtro(coluna, inicio, agora):
    return (coluna >= inicio, coluna <= agora) if inicio is not None else ()


def resumo_planejador(db, inicio, agora):
    atrasada = (PENDENTE | EM_EXECUCAO) & (OrdemProducao.prazo < agora.date())
    incompleta = PENDENTE & or_(OrdemProducao.prazo.is_(None), OrdemProducao.prioridade.is_(None), OrdemProducao.duracao_estimada_minutos.is_(None))
    linha = db.execute(select(*estados(), contagem(atrasada), contagem(incompleta))
        .select_from(OrdemProducao).where(*filtro(OrdemProducao.criado_em, inicio, agora))).one()
    # Planos com ordens já comprometidas não são rascunhos disponíveis para aprovação.
    tem_itens = select(ItemPlanejamento.ordem_id).where(ItemPlanejamento.planejamento_id == Planejamento.id_planejamento).exists()
    comprometido = (select(ItemPlanejamento.ordem_id).join(OrdemProducao, OrdemProducao.id_ordem == ItemPlanejamento.ordem_id)
        .outerjoin(ItemAprovacaoPlanejamento, ItemAprovacaoPlanejamento.ordem_id == ItemPlanejamento.ordem_id)
        .where(ItemPlanejamento.planejamento_id == Planejamento.id_planejamento,
               or_(OrdemProducao.status != "PENDENTE", ItemAprovacaoPlanejamento.ordem_id.is_not(None))).exists())
    aprovado = (select(AprovacaoPlanejamento.id_aprovacao)
        .outerjoin(SugestaoPlanejamento, SugestaoPlanejamento.id_sugestao == AprovacaoPlanejamento.sugestao_id)
        .where(or_(AprovacaoPlanejamento.planejamento_id == Planejamento.id_planejamento,
                   SugestaoPlanejamento.planejamento_id == Planejamento.id_planejamento)).exists())
    planos = db.execute(select(func.count(), contagem(tem_itens & ~comprometido & ~aprovado))
        .select_from(Planejamento).where(*filtro(Planejamento.criado_em, inicio, agora))).one()
    maquina_ativa = (select(produto_maquina.c.id_maquina).join(Maquina, Maquina.id_maquina == produto_maquina.c.id_maquina)
        .where(produto_maquina.c.id_produto == Produto.id_produto, Maquina.ativo.is_(True)).exists())
    familia_ativa = select(Family.id).where(Family.id == Produto.family_id, Family.is_active.is_(True)).exists()
    catalogo = db.execute(select(func.count(), contagem(~familia_ativa), contagem(~maquina_ativa))
        .select_from(Produto).where(Produto.ativo.is_(True))).one()
    return {**resumo_estados(linha[:4]), "atrasadas": linha[4], "incompletas": linha[5],
            "planejamentos": planos[0], "a_planejar_aprovacao": planos[1],
            "produtos_ativos": catalogo[0], "sem_familia_ativa": catalogo[1], "sem_maquina_ativa": catalogo[2],
            "maquinas_ativas": db.scalar(select(func.count()).select_from(Maquina).where(Maquina.ativo.is_(True)))}


def resumo_execucao(db, inicio, agora):
    itens = ItemAprovacaoPlanejamento
    aprovacao = AprovacaoPlanejamento
    def consulta(*campos):
        return (select(*campos).select_from(itens).join(aprovacao, aprovacao.id_aprovacao == itens.aprovacao_id)
            .join(OrdemProducao, OrdemProducao.id_ordem == itens.ordem_id)
            .where(*filtro(aprovacao.aprovado_em, inicio, agora)))
    resumo = resumo_estados(db.execute(consulta(*estados())).one())
    # Agrupamento de todos os itens no banco; apenas dez filas e cinco próximas ordens na resposta.
    filas = (consulta(itens.maquina_id, Maquina.codigo, Maquina.nome, *estados())
        .outerjoin(Maquina, Maquina.id_maquina == itens.maquina_id)
        .group_by(itens.maquina_id, Maquina.codigo, Maquina.nome)
        .order_by(contagem(EM_EXECUCAO).desc(), contagem(PENDENTE).desc(), Maquina.codigo.asc().nulls_last(), itens.maquina_id)
        .limit(11))
    linhas = list(db.execute(filas))
    proximas = (consulta(OrdemProducao.codigo, Produto.nome, aprovacao.nome, Maquina.codigo, Maquina.nome, itens.posicao)
        .join(Produto, Produto.id_produto == OrdemProducao.produto_id)
        .outerjoin(Maquina, Maquina.id_maquina == itens.maquina_id)
        .where(PENDENTE).order_by(aprovacao.aprovado_em, aprovacao.id_aprovacao, itens.posicao).limit(5))
    return {**resumo, "mais_filas": len(linhas) > 10,
        "filas": [{"maquina_id": str(r[0]) if r[0] is not None else None, "codigo": r[1], "nome": r[2], **resumo_estados(r[3:])} for r in linhas[:10]],
        "proximas": [dict(zip(("ordem", "produto", "planejamento", "codigo_maquina", "maquina", "posicao"), r)) for r in db.execute(proximas)]}


@router.get("")
def consultar_dashboard(periodo: Literal["todos", "hoje", "7", "30"] = "todos",
                        usuario: Usuario = Depends(get_current_user), db: Session = Depends(get_db)):
    perfis = set(db.scalars(select(Perfil.codigo).join(usuario_perfil, usuario_perfil.c.id_perfil == Perfil.id_perfil)
        .where(usuario_perfil.c.id_usuario == usuario.id_usuario)))
    if not perfis.intersection({"PLANEJADOR", "OPERADOR", "ADMINISTRADOR"}):
        raise HTTPException(403, "Acesso não autorizado para este perfil.")
    agora = datetime.now(FUSO)
    inicio = janela(agora, periodo)
    resposta = {"periodo": periodo, "atualizado_em": agora.isoformat()}
    if "PLANEJADOR" in perfis:
        resposta["planejador"] = resumo_planejador(db, inicio, agora)
    if "OPERADOR" in perfis:
        resposta["execucao"] = resumo_execucao(db, inicio, agora)
    if "ADMINISTRADOR" in perfis:
        total, ativos = db.execute(select(func.count(), contagem(Usuario.ativo.is_(True))).select_from(Usuario)).one()
        resposta["administrador"] = {"total": total, "ativos": ativos, "inativos": total - ativos}
    return resposta
