from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_profiles
from app.models.aprovacao_planejamento import AprovacaoPlanejamento
from app.models.replanejamento import Replanejamento
from app.models.usuario import Usuario
from app.schemas.replanejamento import ReplanejamentoResponse
from app.services.replanejamento import (
    carregar_dados,
    contexto_atual,
    contextos_equivalentes,
    gerar_proposta,
    identificar_alteracoes,
    limites_das_ordens_em_execucao,
    ordens_pendentes,
    posicoes_respeitam_execucao,
    ultimas_ordens_por_maquina,
)

router = APIRouter(prefix="/aprovacoes/{aprovacao_id}/replanejamentos")
PLANEJADOR = Depends(require_profiles("PLANEJADOR"))


def _aprovacao(db: Session, aprovacao_id: UUID) -> AprovacaoPlanejamento:
    aprovacao = db.get(AprovacaoPlanejamento, aprovacao_id, with_for_update=True)
    if aprovacao is None:
        raise HTTPException(404, "Planejamento aprovado não encontrado.")
    return aprovacao


def _proposta(db: Session, aprovacao_id: UUID, replanejamento_id: UUID) -> Replanejamento:
    proposta = db.scalar(select(Replanejamento).where(
        Replanejamento.aprovacao_id == aprovacao_id,
        Replanejamento.id_replanejamento == replanejamento_id,
    ))
    if proposta is None:
        raise HTTPException(404, "Proposta de replanejamento não encontrada.")
    return proposta


def _resposta(proposta: Replanejamento) -> ReplanejamentoResponse:
    return ReplanejamentoResponse(
        id_replanejamento=proposta.id_replanejamento, aprovacao_id=proposta.aprovacao_id,
        status=proposta.status, decidido_em=proposta.decidido_em, **proposta.proposta,
    )


def _decidir(db: Session, proposta: Replanejamento, usuario: Usuario, estado: str):
    decidido_em = db.scalar(select(func.clock_timestamp()))
    proposta.status = estado
    proposta.decidido_por = usuario.id_usuario
    proposta.decidido_em = decidido_em
    db.flush()


@router.post("", response_model=ReplanejamentoResponse)
def gerar_replanejamento(
    aprovacao_id: UUID, db: Session = Depends(get_db), usuario: Usuario = PLANEJADOR,
):
    aprovacao = _aprovacao(db, aprovacao_id)
    itens = aprovacao.itens
    dados = carregar_dados(db, [i.ordem_id for i in itens])
    pendentes = ordens_pendentes(itens, dados)
    if not pendentes:
        raise HTTPException(409, "Não existem ordens pendentes disponíveis para reorganização.")

    contexto = contexto_atual(db, itens, dados)
    ultima_publicacao = db.scalar(select(func.max(Replanejamento.decidido_em)).where(
        Replanejamento.aprovacao_id == aprovacao_id, Replanejamento.status == "APROVADO",
    )) or aprovacao.aprovado_em
    ultimas_ordens = ultimas_ordens_por_maquina(itens, dados)
    motivos = identificar_alteracoes(
        pendentes, dados, contexto, aprovacao.contexto_replanejamento or {}, ultima_publicacao, ultimas_ordens,
    )
    if not motivos:
        raise HTTPException(409, "Não existem alterações que justifiquem um novo planejamento.")

    limites_execucao = limites_das_ordens_em_execucao(itens, dados)
    anterior = db.scalar(select(Replanejamento).where(
        Replanejamento.aprovacao_id == aprovacao_id, Replanejamento.status == "PENDENTE",
    ))
    if (anterior is not None and anterior.contexto == contexto
            and posicoes_respeitam_execucao(anterior.proposta["pendentes"], limites_execucao)):
        return _resposta(anterior)

    ids_pendentes = {item.ordem_id for item in pendentes}
    itens_preservados = [i for i in itens if i.ordem_id not in ids_pendentes]
    novos_itens = gerar_proposta(
        pendentes, dados, ultimas_ordens, datetime.now(ZoneInfo("America/Recife")),
        posicoes_preservadas={i.posicao for i in itens_preservados},
        limites_execucao=limites_execucao,
    )
    preservadas = [
        {
            "ordem_id": str(i.ordem_id), "codigo_ordem": dados.ordens[i.ordem_id].codigo,
            "posicao": i.posicao, "maquina_id": str(i.maquina_id) if i.maquina_id else None,
            "status": dados.ordens[i.ordem_id].status,
        }
        for i in itens_preservados
    ]
    if anterior is not None:
        _decidir(db, anterior, usuario, "CANCELADO")
    proposta = Replanejamento(
        aprovacao_id=aprovacao_id, criado_por=usuario.id_usuario, contexto=contexto,
        proposta={"motivos": motivos, "pendentes": novos_itens, "preservadas": preservadas},
    )
    db.add(proposta)
    db.flush()
    resposta = _resposta(proposta)
    db.commit()
    return resposta


@router.post("/{replanejamento_id}/aprovar", response_model=ReplanejamentoResponse)
def aprovar_replanejamento(
    aprovacao_id: UUID, replanejamento_id: UUID,
    db: Session = Depends(get_db), usuario: Usuario = PLANEJADOR,
):
    aprovacao = _aprovacao(db, aprovacao_id)
    proposta = _proposta(db, aprovacao_id, replanejamento_id)
    if proposta.status == "APROVADO":
        return _resposta(proposta)
    if proposta.status != "PENDENTE":
        raise HTTPException(409, "A proposta foi cancelada. Gere um novo replanejamento.")

    itens = aprovacao.itens
    dados = carregar_dados(db, [i.ordem_id for i in itens])
    if not contextos_equivalentes(proposta.contexto, contexto_atual(db, itens, dados)):
        raise HTTPException(409, "A produção mudou após a geração da proposta. Gere um novo replanejamento.")
    pendentes = ordens_pendentes(itens, dados)
    alocacoes = {UUID(item["ordem_id"]): item for item in proposta.proposta["pendentes"]}
    if alocacoes.keys() != {item.ordem_id for item in pendentes}:
        raise HTTPException(409, "As ordens pendentes mudaram. Gere um novo replanejamento.")
    if not posicoes_respeitam_execucao(proposta.proposta["pendentes"], limites_das_ordens_em_execucao(itens, dados)):
        raise HTTPException(409, "A proposta posiciona ordens antes de uma ordem em execução. Gere um novo replanejamento.")

    # Permite trocar duas posições na mesma transação. A unicidade por ordem
    # e a integridade da sequência são conferidas pelo banco no commit.
    db.execute(text("SET CONSTRAINTS uq_item_aprovacao_posicao DEFERRED"))
    for item in pendentes:
        proposta_item = alocacoes[item.ordem_id]
        item.posicao = proposta_item["posicao"]
        item.maquina_id = UUID(proposta_item["maquina_id"])

    aprovacao.contexto_replanejamento = {**dados.base, "execucao": proposta.contexto["execucao"]}
    _decidir(db, proposta, usuario, "APROVADO")
    resposta = _resposta(proposta)
    db.commit()
    return resposta


@router.delete("/{replanejamento_id}", response_model=ReplanejamentoResponse)
def cancelar_replanejamento(
    aprovacao_id: UUID, replanejamento_id: UUID,
    db: Session = Depends(get_db), usuario: Usuario = PLANEJADOR,
):
    _aprovacao(db, aprovacao_id)
    proposta = _proposta(db, aprovacao_id, replanejamento_id)
    if proposta.status == "APROVADO":
        raise HTTPException(409, "A programação atualizada já foi aprovada.")
    if proposta.status == "CANCELADO":
        return _resposta(proposta)
    _decidir(db, proposta, usuario, "CANCELADO")
    resposta = _resposta(proposta)
    db.commit()
    return resposta
