from dataclasses import dataclass
from datetime import datetime, timedelta
from math import ceil
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.aprovacao_planejamento import ItemAprovacaoPlanejamento
from app.models.family import Family
from app.models.interrupcao_producao import InterrupcaoProducao
from app.models.maquina import Maquina
from app.models.ordem_producao import OrdemProducao
from app.models.produto import Produto
from app.models.produto_maquina import produto_maquina
from app.models.tempo_setup_familia import TempoSetupFamilia
from app.services.distribuicao_maquinas import distribuir_ordens, redistribuir_com_setups_cadastrados
from app.services.sequenciamento import DadosSequenciamento, pode_iniciar_fila
from app.services.sequenciamento_maquinas import sugerir_sequencia_por_maquina


def _iso(valor):
    return valor.isoformat() if valor is not None else None


@dataclass
class DadosReplanejamento:
    ordens: dict[UUID, OrdemProducao]
    familias: dict[UUID, UUID | None]
    maquinas: dict[UUID, dict[UUID, str]]
    tempos: dict[tuple[UUID, UUID], int]
    base: dict


def carregar_dados(db: Session, ordens_ids: list[UUID]) -> DadosReplanejamento:
    # Operações de execução disputam os mesmos locks nas ordens. Consultar as
    # entradas de catálogo depois de bloquear as ordens evita usar dados antigos.
    ordens = {o.id_ordem: o for o in db.scalars(
        select(OrdemProducao).where(OrdemProducao.id_ordem.in_(ordens_ids))
        .order_by(OrdemProducao.id_ordem).with_for_update()
        .execution_options(populate_existing=True)
    )}
    produtos_ids = {o.produto_id for o in ordens.values()}
    produtos = {
        id_produto: (familia, ativo)
        for id_produto, familia, ativo in db.execute(
            select(Produto.id_produto, Produto.family_id, Produto.ativo)
            .where(Produto.id_produto.in_(produtos_ids))
            .order_by(Produto.id_produto).with_for_update(read=True)
        )
    }
    familias_ids = {familia for familia, _ in produtos.values() if familia is not None}
    familias_ativas = dict(db.execute(
        select(Family.id, Family.is_active).where(Family.id.in_(familias_ids))
        .order_by(Family.id).with_for_update(read=True)
    ).all())
    maquinas_por_produto: dict[UUID, dict[UUID, str]] = {produto: {} for produto in produtos}
    for produto, maquina, codigo in db.execute(
        select(produto_maquina.c.id_produto, Maquina.id_maquina, Maquina.codigo)
        .join(Maquina, Maquina.id_maquina == produto_maquina.c.id_maquina)
        .where(produto_maquina.c.id_produto.in_(produtos_ids), Maquina.ativo.is_(True))
        .order_by(Maquina.id_maquina, produto_maquina.c.id_produto)
        .with_for_update(read=True, of=[Maquina, produto_maquina])
    ):
        maquinas_por_produto[produto][maquina] = codigo
    t = TempoSetupFamilia
    tempos = {
        (origem, destino): tempo for origem, destino, tempo in db.execute(
            select(t.familia_origem_id, t.familia_destino_id, t.tempo_setup_minutos)
            .where(t.familia_origem_id.in_(familias_ids), t.familia_destino_id.in_(familias_ids))
            .order_by(t.familia_origem_id, t.familia_destino_id).with_for_update(read=True)
        )
    }

    familias = {o.id_ordem: produtos[o.produto_id][0] for o in ordens.values()}
    maquinas = {o.id_ordem: maquinas_por_produto[o.produto_id] for o in ordens.values()}
    entradas = {
        str(id_ordem): {
            "produto_id": str(ordem.produto_id),
            "familia_id": str(familia) if (familia := familias[id_ordem]) else None,
            "produto_ativo": produtos[ordem.produto_id][1],
            "familia_ativa": familias_ativas.get(familia),
            "prazo": _iso(ordem.prazo),
            "prioridade": ordem.prioridade,
            "duracao": ordem.duracao_estimada_minutos,
            "quantidade": str(ordem.quantidade),
            "maquinas": {str(maquina): codigo for maquina, codigo in maquinas[id_ordem].items()},
        }
        for id_ordem, ordem in ordens.items()
    }
    return DadosReplanejamento(
        ordens, familias, maquinas, tempos,
        {"ordens": entradas, "setups": {f"{origem}/{destino}": tempo for (origem, destino), tempo in tempos.items()}},
    )


def ordens_pendentes(
    itens: list[ItemAprovacaoPlanejamento], dados: DadosReplanejamento,
) -> list[ItemAprovacaoPlanejamento]:
    return [
        item for item in itens
        if dados.ordens[item.ordem_id].status == "PENDENTE"
        and dados.ordens[item.ordem_id].iniciado_em is None
        and dados.ordens[item.ordem_id].concluido_em is None
    ]


def contexto_atual(db: Session, itens: list[ItemAprovacaoPlanejamento], dados: DadosReplanejamento) -> dict:
    interrupcao = db.scalar(
        select(InterrupcaoProducao.registrado_em)
        .where(InterrupcaoProducao.ordem_id.in_(dados.ordens))
        .order_by(InterrupcaoProducao.registrado_em.desc()).limit(1)
    )
    return {
        **dados.base,
        "interrupcao": _iso(interrupcao),
        "execucao": {
            str(id_ordem): {
                "status": ordem.status,
                "inicio": _iso(ordem.iniciado_em),
                "fim": _iso(ordem.concluido_em),
                "tempo_real": str(ordem.tempo_real_execucao_minutos) if ordem.tempo_real_execucao_minutos is not None else None,
            }
            for id_ordem, ordem in dados.ordens.items()
        },
        "alocacoes": [[str(i.ordem_id), str(i.maquina_id) if i.maquina_id else None, i.posicao] for i in itens],
    }


def ultimas_ordens_por_maquina(
    itens: list[ItemAprovacaoPlanejamento], dados: DadosReplanejamento,
) -> dict[UUID, OrdemProducao]:
    ultimas = {}
    for item in itens:
        ordem = dados.ordens[item.ordem_id]
        if item.maquina_id is None or ordem.iniciado_em is None:
            continue
        anterior = ultimas.get(item.maquina_id)
        chave = (ordem.concluido_em is None, ordem.concluido_em or ordem.iniciado_em, ordem.id_ordem)
        if anterior is None or chave > anterior[0]:
            ultimas[item.maquina_id] = (chave, ordem)
    return {maquina: ordem for maquina, (_, ordem) in ultimas.items()}


def _entrada_comparavel(entrada: dict) -> dict:
    # A compatibilidade é definida pelos IDs das máquinas ativas. Seus códigos
    # continuam disponíveis na proposta para exibição.
    return {**entrada, "maquinas": entrada["maquinas"].keys()}


def contextos_equivalentes(anterior: dict, atual: dict) -> bool:
    def normalizar(contexto: dict) -> dict:
        return {
            **contexto,
            "ordens": {ordem: _entrada_comparavel(entrada) for ordem, entrada in contexto["ordens"].items()},
        }

    return normalizar(anterior) == normalizar(atual)


def limites_das_ordens_em_execucao(
    itens: list[ItemAprovacaoPlanejamento], dados: DadosReplanejamento,
) -> dict[UUID, int]:
    limites: dict[UUID, int] = {}
    for item in itens:
        maquina = item.maquina_id
        if maquina is not None and dados.ordens[item.ordem_id].status == "EM_EXECUCAO":
            limites[maquina] = max(limites.get(maquina, 0), item.posicao)
    return limites


def posicoes_respeitam_execucao(pendentes: list[dict], limites: dict[UUID, int]) -> bool:
    return all(item["posicao"] > limites.get(UUID(item["maquina_id"]), 0) for item in pendentes)


def identificar_alteracoes(
    pendentes: list[ItemAprovacaoPlanejamento],
    dados: DadosReplanejamento,
    contexto: dict,
    base: dict,
    publicado_em: datetime,
    ultimas_ordens: dict[UUID, OrdemProducao],
) -> list[str]:
    motivos = []
    if contexto["interrupcao"] and datetime.fromisoformat(contexto["interrupcao"]) > publicado_em:
        motivos.append("Interrupção registrada após a última aprovação.")
    if any(
        i.maquina_id is not None and i.maquina_id not in dados.maquinas[i.ordem_id]
        for i in pendentes
    ):
        motivos.append("Máquina atribuída indisponível ou incompatível com uma ordem pendente.")
    entradas_anteriores = base.get("ordens", {})
    entradas_atuais = dados.base["ordens"]
    if any(
        (ordem := str(i.ordem_id)) in entradas_anteriores
        and _entrada_comparavel(entradas_anteriores[ordem]) != _entrada_comparavel(entradas_atuais[ordem])
        for i in pendentes
    ):
        motivos.append("Dados das ordens pendentes ou dos seus produtos e máquinas foram alterados.")
    familias_por_maquina: dict[UUID, set[UUID]] = {}
    for item in pendentes:
        familia = dados.familias[item.ordem_id]
        if familia is not None:
            for maquina in dados.maquinas[item.ordem_id]:
                familias_por_maquina.setdefault(maquina, set()).add(familia)
    pares = {
        f"{origem}/{destino}"
        for maquina, familias in familias_por_maquina.items()
        for destino in familias
        for origem in familias | (
            {dados.familias[ultimas_ordens[maquina].id_ordem]} if maquina in ultimas_ordens else set()
        )
        if origem is not None and origem != destino
    }
    tempos_anteriores = base.get("setups", dados.base["setups"])
    tempos_atuais = dados.base["setups"]
    if any(tempos_anteriores.get(par) != tempos_atuais.get(par) for par in pares):
        motivos.append("Tempos de setup usados no planejamento foram alterados.")
    execucao_anterior = base.get("execucao", {})
    if any(
        ordem.tempo_real_execucao_minutos is not None
        and ordem.duracao_estimada_minutos is not None
        and ordem.tempo_real_execucao_minutos > ordem.duracao_estimada_minutos
        and execucao_anterior.get(str(ordem.id_ordem), {}).get("tempo_real")
        != contexto["execucao"][str(ordem.id_ordem)]["tempo_real"]
        for ordem in dados.ordens.values()
    ):
        motivos.append("Tempo real registrado acima da estimativa de execução.")
    return motivos


def gerar_proposta(
    pendentes: list[ItemAprovacaoPlanejamento], dados: DadosReplanejamento,
    ultimas_ordens: dict[UUID, OrdemProducao], agora: datetime,
    *, posicoes_preservadas: set[int], limites_execucao: dict[UUID, int],
) -> list[dict]:
    familias = {}
    maquinas = {}
    entradas = {}
    for item in pendentes:
        ordem_id = item.ordem_id
        ordem = dados.ordens[ordem_id]
        entrada = dados.base["ordens"][str(ordem_id)]
        familia = dados.familias[ordem_id]
        if familia is None or not entrada["familia_ativa"] or not entrada["produto_ativo"]:
            raise HTTPException(422, f"A ordem {ordem.codigo} precisa de produto e família ativos.")
        if not dados.maquinas[ordem_id]:
            raise HTTPException(422, f"A ordem {ordem.codigo} não possui máquina compatível ativa.")
        familias[ordem_id] = familia
        maquinas[ordem_id] = dados.maquinas[ordem_id]
        entradas[ordem_id] = DadosSequenciamento(
            ordem.prazo, ordem.prioridade or "Baixa", ordem.duracao_estimada_minutos or 0,
        )

    # A fila pendente parte da família em execução ou da última conclusão da
    # própria programação na máquina. Os itens preservados mantêm suas posições.
    iniciais = {
        maquina: familia for maquina, ordem in ultimas_ordens.items()
        if (familia := dados.familias[ordem.id_ordem]) is not None
    }
    carga = {}
    for maquina, ordem in ultimas_ordens.items():
        if ordem.concluido_em is not None:
            continue
        decorrido = ordem.tempo_real_execucao_minutos
        if decorrido is None:
            decorrido = max(0, (agora - ordem.iniciado_em).total_seconds() / 60)
        carga[maquina] = max(1, ceil((ordem.duracao_estimada_minutos or 1) - decorrido))
    duracoes = {ordem: info.duracao_estimada_minutos or 1 for ordem, info in entradas.items()}
    distribuicao = distribuir_ordens(maquinas, carga_inicial=carga, duracoes=duracoes)
    familias_por_maquina: dict[UUID, set[UUID]] = {}
    for ordem, maquina in distribuicao.items():
        familias_por_maquina.setdefault(maquina, set()).add(familias[ordem])
    if any(
        not any(pode_iniciar_fila(iniciais.get(maquina), familia, dados.tempos) for familia in grupo)
        or any(origem != destino and (origem, destino) not in dados.tempos for origem in grupo for destino in grupo)
        for maquina, grupo in familias_por_maquina.items()
    ):
        distribuicao = redistribuir_com_setups_cadastrados(
            maquinas, familias, dados.tempos, familias_iniciais=iniciais,
            carga_inicial=carga, duracoes=duracoes,
        )
        if distribuicao is None:
            raise HTTPException(422, "Não há uma combinação de máquinas compatíveis com todos os tempos de setup necessários.")

    sequencia, tempos, _ = sugerir_sequencia_por_maquina(
        familias, distribuicao, dados.tempos, dados_por_ordem=entradas, inicio=agora,
        inicio_por_maquina={maquina: agora + timedelta(minutes=minutos) for maquina, minutos in carga.items()},
        familias_iniciais=iniciais,
    )
    anteriores = {item.ordem_id: item for item in pendentes}
    proposta = []
    posicao = 0
    for ordem, setup in zip(sequencia, tempos, strict=True):
        maquina = distribuicao[ordem]
        # Avança na ordem do sequenciador e mantém as posições das ordens preservadas.
        posicao = max(posicao, limites_execucao.get(maquina, 0)) + 1
        while posicao in posicoes_preservadas:
            posicao += 1
        proposta.append({
            "ordem_id": str(ordem), "codigo_ordem": dados.ordens[ordem].codigo,
            "posicao_anterior": anteriores[ordem].posicao, "posicao": posicao,
            "maquina_anterior_id": str(anteriores[ordem].maquina_id) if anteriores[ordem].maquina_id else None,
            "maquina_id": str(maquina), "codigo_maquina": maquinas[ordem][maquina],
            "setup_minutos": setup, "prazo": _iso(entradas[ordem].prazo),
            "prioridade": dados.ordens[ordem].prioridade,
            "duracao_estimada_minutos": dados.ordens[ordem].duracao_estimada_minutos,
        })
    return proposta
