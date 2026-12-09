from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_db, require_profiles
from app.models.family import Family
from app.models.maquina import Maquina
from app.models.produto import Produto
from app.models.ordem_producao import OrdemProducao
from app.models.usuario import Usuario
from app.schemas.produto import (
    ProdutoCreate,
    ProdutoFamiliaUpdate,
    ProdutoResponse,
    ProdutoUpdate,
    ProdutoStatusUpdate,
)
from app.schemas.produto_maquina import (
    ProdutoMaquinasResponse,
    ProdutoMaquinasUpdate,
)


router = APIRouter()

def validar_familia(db: Session, family_id: UUID | None, atual: UUID | None = None):
    if family_id is None:
        return
    familia = db.get(Family, family_id)
    if familia is None:
        raise HTTPException(status_code=404, detail="Família não encontrada.")
    if not familia.is_active and family_id != atual:
        raise HTTPException(status_code=422, detail="Não é possível associar uma família inativa.")


def validar_maquinas(db: Session, maquinas_ids: list[UUID]) -> list[Maquina]:
    if len(maquinas_ids) != len(set(maquinas_ids)):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="A lista contém máquinas duplicadas.",
        )

    maquinas = list(
        db.scalars(
            select(Maquina).where(
                Maquina.id_maquina.in_(maquinas_ids)
            )
        ).all()
    )

    if len(maquinas) != len(maquinas_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uma ou mais máquinas não foram encontradas.",
        )

    if any(not maquina.ativo for maquina in maquinas):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Não é possível associar máquinas inativas.",
        )

    return maquinas


def obter_produto(db: Session, produto_id: UUID) -> Produto:
    produto = db.scalar(select(Produto).where(Produto.id_produto == produto_id).with_for_update())
    if produto is None:
        raise HTTPException(status_code=404, detail="Produto não encontrado.")
    return produto


def possui_ordens(db: Session, produto_id: UUID) -> bool:
    return db.scalar(select(OrdemProducao.id_ordem).where(OrdemProducao.produto_id == produto_id).limit(1)) is not None


@router.put("/{produto_id}", response_model=ProdutoResponse)
def atualizar_produto(
    produto_id: UUID,
    dados: ProdutoUpdate,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    produto = obter_produto(db, produto_id)
    codigo = dados.codigo.upper()
    if db.scalar(select(Produto.id_produto).where(Produto.codigo == codigo, Produto.id_produto != produto_id)) is not None:
        raise HTTPException(status_code=409, detail="Já existe um produto com este código.")
    if (codigo, dados.nome, dados.unidade) != (produto.codigo, produto.nome, produto.unidade) and possui_ordens(db, produto_id):
        raise HTTPException(status_code=409, detail="O produto possui ordens vinculadas. Código, nome e unidade não podem ser alterados para preservar o histórico.")
    # O formulário envia explicitamente os vínculos. Omissão preserva os atuais.
    if "family_id" in dados.model_fields_set:
        validar_familia(db, dados.family_id, produto.family_id)
        produto.family_id = dados.family_id
    if "maquinas_ids" in dados.model_fields_set and set(dados.maquinas_ids) != set(produto.maquinas_ids):
        produto.maquinas_compativeis = validar_maquinas(db, dados.maquinas_ids)
    elif "maquinas_ids" in dados.model_fields_set and len(dados.maquinas_ids) != len(set(dados.maquinas_ids)):
        raise HTTPException(status_code=422, detail="A lista contém máquinas duplicadas.")
    produto.codigo, produto.nome, produto.unidade = codigo, dados.nome, dados.unidade
    try:
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(status_code=409, detail="Não foi possível atualizar o produto. Verifique os dados e os vínculos.") from erro
    db.refresh(produto)
    return produto


@router.patch("/{produto_id}/status", response_model=ProdutoResponse)
def atualizar_status_produto(
    produto_id: UUID,
    dados: ProdutoStatusUpdate,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    produto = obter_produto(db, produto_id)
    produto.ativo = dados.ativo
    db.commit()
    db.refresh(produto)
    return produto


@router.delete("/{produto_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_produto(
    produto_id: UUID,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    produto = obter_produto(db, produto_id)
    if possui_ordens(db, produto_id):
        raise HTTPException(status_code=409, detail="O produto possui ordens de produção vinculadas e não pode ser excluído. Inative-o para impedir novas ordens.")
    db.delete(produto)
    try:
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(status_code=409, detail="O produto possui registros vinculados e não pode ser excluído.") from erro




@router.get(
    "",
    response_model=list[ProdutoResponse],
)
def listar_produtos(
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    produtos = db.scalars(
        select(Produto).options(selectinload(Produto.maquinas_compativeis)).order_by(Produto.codigo)
    ).all()

    return produtos


@router.post(
    "",
    response_model=ProdutoResponse,
    status_code=status.HTTP_201_CREATED,
)
def criar_produto(
    dados: ProdutoCreate,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    codigo = dados.codigo.strip().upper()
    nome = dados.nome.strip()
    unidade = dados.unidade.strip()

    produto_existente = db.scalar(
        select(Produto).where(Produto.codigo == codigo)
    )

    if produto_existente is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um produto com este código.",
        )

    validar_familia(db, dados.family_id)
    maquinas = validar_maquinas(db, dados.maquinas_ids)
    produto = Produto(
        codigo=codigo,
        nome=nome,
        unidade=unidade,
        family_id=dados.family_id,
        maquinas_compativeis=maquinas,
    )

    db.add(produto)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não foi possível cadastrar o produto.",
        )

    db.refresh(produto)

    return produto


@router.patch(
    "/{produto_id}/familia",
    response_model=ProdutoResponse,
)
def associar_produto_familia(
    produto_id: UUID,
    dados: ProdutoFamiliaUpdate,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    produto = obter_produto(db, produto_id)
    validar_familia(db, dados.family_id, produto.family_id)

    produto.family_id = dados.family_id

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não foi possível associar o produto à família.",
        )

    db.refresh(produto)

    return produto

@router.get(
    "/{produto_id}/maquinas",
    response_model=ProdutoMaquinasResponse,
)
def listar_maquinas_compativeis(
    produto_id: UUID,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    produto = db.get(Produto, produto_id)

    if produto is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Produto não encontrado.",
        )

    maquinas = db.scalars(
        select(Maquina)
        .join(Maquina.produtos_compativeis)
        .where(Produto.id_produto == produto_id)
        .order_by(Maquina.codigo)
    ).all()

    return {
        "id_produto": produto_id,
        "maquinas_compativeis": maquinas,
        "possui_maquina_compativel": len(maquinas) > 0,
    }


@router.put(
    "/{produto_id}/maquinas",
    response_model=ProdutoMaquinasResponse,
)
def definir_maquinas_compativeis(
    produto_id: UUID,
    dados: ProdutoMaquinasUpdate,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
):
    produto = obter_produto(db, produto_id)

    maquinas = validar_maquinas(db, dados.maquinas_ids)

    produto.maquinas_compativeis = maquinas

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não foi possível atualizar as compatibilidades.",
        )

    maquinas.sort(key=lambda maquina: maquina.codigo)

    return {
        "id_produto": produto_id,
        "maquinas_compativeis": maquinas,
        "possui_maquina_compativel": len(maquinas) > 0,
    }
