"""Estado de sugestões vinculadas, sem inferir vínculos de sugestões avulsas."""
from hashlib import sha256
import json
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.aprovacao_planejamento import AprovacaoPlanejamento, ItemAprovacaoPlanejamento
from app.models.item_planejamento import ItemPlanejamento
from app.models.maquina import Maquina
from app.models.ordem_producao import OrdemProducao
from app.models.produto import Produto
from app.models.family import Family
from app.models.produto_maquina import produto_maquina
from app.models.sugestao_planejamento import SugestaoPlanejamento
from app.models.tempo_setup_familia import TempoSetupFamilia


def ultima_sugestao(db: Session, plano_id: UUID):
    return db.scalar(select(SugestaoPlanejamento).where(
        SugestaoPlanejamento.planejamento_id == plano_id,
    ).order_by(SugestaoPlanejamento.geracao.desc()).limit(1))


def assinatura_plano(db: Session, plano_id: UUID) -> str:
    # Consultas de valores escalares, sem reutilizar objetos de catálogo do identity map.
    itens = list(db.execute(select(ItemPlanejamento.ordem_id, ItemPlanejamento.maquina_id, ItemPlanejamento.posicao,
        OrdemProducao.produto_id, OrdemProducao.quantidade, OrdemProducao.prazo, OrdemProducao.prioridade,
        OrdemProducao.duracao_estimada_minutos, Produto.family_id, Produto.ativo, Family.is_active,
    ).join(OrdemProducao, ItemPlanejamento.ordem_id == OrdemProducao.id_ordem)
     .join(Produto, OrdemProducao.produto_id == Produto.id_produto)
     .outerjoin(Family, Produto.family_id == Family.id)
     .where(ItemPlanejamento.planejamento_id == plano_id).order_by(ItemPlanejamento.posicao)))
    produtos = {i[3] for i in itens}
    familias = {i[8] for i in itens if i[8] is not None}
    maquinas = list(db.execute(select(produto_maquina.c.id_produto, Maquina.id_maquina, Maquina.codigo, Maquina.ativo)
        .join(Maquina, Maquina.id_maquina == produto_maquina.c.id_maquina)
        .where(produto_maquina.c.id_produto.in_(produtos))
        .order_by(produto_maquina.c.id_produto, Maquina.id_maquina)))
    tempos = list(db.execute(select(TempoSetupFamilia.familia_origem_id, TempoSetupFamilia.familia_destino_id, TempoSetupFamilia.tempo_setup_minutos)
        .where(TempoSetupFamilia.familia_origem_id.in_(familias), TempoSetupFamilia.familia_destino_id.in_(familias))
        .order_by(TempoSetupFamilia.familia_origem_id, TempoSetupFamilia.familia_destino_id)))
    dados = [[list(linha) for linha in grupo] for grupo in (itens, maquinas, tempos)]
    return sha256(json.dumps(dados, default=str, separators=(",", ":")).encode()).hexdigest()


def sugestao_vigente(db: Session, sugestao: SugestaoPlanejamento) -> bool:
    if sugestao.planejamento_id is None:
        # A alternativa avulsa pode ser usada no fluxo legado, mas não aprovar
        # ordens que já pertencem a um plano com máquinas atribuídas.
        ids = [i.ordem_id for i in sugestao.itens]
        return db.scalar(select(ItemPlanejamento.ordem_id).where(
            ItemPlanejamento.ordem_id.in_(ids), ItemPlanejamento.maquina_id.is_not(None),
        ).limit(1)) is None
    atual = ultima_sugestao(db, sugestao.planejamento_id)
    return (atual is not None and atual.id_sugestao == sugestao.id_sugestao
            and sugestao.assinatura == assinatura_plano(db, sugestao.planejamento_id))


def situacao_plano(db: Session, plano) -> str:
    ids = [i.ordem_id for i in plano.itens]
    aprovacao_direta = db.scalar(select(AprovacaoPlanejamento.id_aprovacao).outerjoin(
        SugestaoPlanejamento, AprovacaoPlanejamento.sugestao_id == SugestaoPlanejamento.id_sugestao
    ).where((AprovacaoPlanejamento.planejamento_id == plano.id_planejamento) |
            (SugestaoPlanejamento.planejamento_id == plano.id_planejamento)).limit(1))
    if aprovacao_direta is not None:
        return "APROVADO"
    if db.scalar(select(ItemAprovacaoPlanejamento.ordem_id).where(ItemAprovacaoPlanejamento.ordem_id.in_(ids)).limit(1)) is not None:
        return "PROTEGIDO"
    if db.scalar(select(OrdemProducao.id_ordem).where(OrdemProducao.id_ordem.in_(ids), OrdemProducao.status != "PENDENTE").limit(1)) is not None:
        return "PROTEGIDO"
    sugestao = ultima_sugestao(db, plano.id_planejamento)
    if sugestao is None:
        return "RASCUNHO"
    return "SUGESTAO_GERADA" if sugestao.assinatura == assinatura_plano(db, plano.id_planejamento) else "DESATUALIZADO"
