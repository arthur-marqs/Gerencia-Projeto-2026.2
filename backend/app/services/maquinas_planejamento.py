from uuid import UUID

from sqlalchemy import select, tuple_
from sqlalchemy.orm import Session

from app.models.maquina import Maquina
from app.models.ordem_producao import OrdemProducao
from app.models.produto_maquina import produto_maquina


def ordens_com_maquina_invalida(db: Session, atribuicoes: dict[UUID, UUID], *, bloquear: bool = False) -> set[UUID]:
    if not atribuicoes:
        return set()
    consulta = (
        select(OrdemProducao.id_ordem, Maquina.id_maquina)
        .join(produto_maquina, produto_maquina.c.id_produto == OrdemProducao.produto_id)
        .join(Maquina, Maquina.id_maquina == produto_maquina.c.id_maquina)
        .where(Maquina.ativo.is_(True), tuple_(OrdemProducao.id_ordem, Maquina.id_maquina).in_(list(atribuicoes.items())))
    )
    if bloquear:
        consulta = consulta.order_by(Maquina.id_maquina, produto_maquina.c.id_produto).with_for_update(read=True, of=[Maquina, produto_maquina])
    validas = {ordem for ordem, _ in db.execute(consulta)}
    return set(atribuicoes) - validas
