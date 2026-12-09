from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_profiles
from app.models.family import Family
from app.models.usuario import Usuario
from app.models.produto import Produto
from app.models.tempo_setup_familia import TempoSetupFamilia
from app.schemas.family import FamilyCreate, FamilyRead, FamilyUpdate


router = APIRouter(prefix="/families", tags=["Famílias de produtos"])


@router.get("", response_model=list[FamilyRead])
def listar_familias(
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
    db: Session = Depends(get_db),
):
    quantidade = (
        select(func.count(Produto.id_produto))
        .where(Produto.family_id == Family.id)
        .correlate(Family)
        .scalar_subquery()
    )
    rows = db.execute(select(Family, quantidade).order_by(Family.name, Family.code))
    return [FamilyRead.model_validate(familia).model_copy(update={"product_count": total})
            for familia, total in rows]


@router.post(
    "",
    response_model=FamilyRead,
    status_code=status.HTTP_201_CREATED,
)
def cadastrar_familia(
    dados: FamilyCreate,
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
    db: Session = Depends(get_db),
):
    existente = db.scalar(select(Family).where(Family.code == dados.code))
    if existente is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe uma família cadastrada com este código.",
        )

    familia = Family(
        code=dados.code,
        name=dados.name,
        description=dados.description,
    )
    db.add(familia)

    try:
        db.commit()
    except IntegrityError as exc:
        # A constraint única também cobre dois cadastros simultâneos do mesmo código.
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe uma família cadastrada com este código.",
        ) from exc

    db.refresh(familia)
    return familia


@router.put("/{family_id}", response_model=FamilyRead)
def atualizar_familia(
    family_id: UUID,
    dados: FamilyUpdate,
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
    db: Session = Depends(get_db),
):
    try:
        familia = db.scalar(
            update(Family)
            .where(Family.id == family_id, Family.version == dados.version)
            .values(code=dados.code, name=dados.name, description=dados.description,
                    version=Family.version + 1, updated_at=func.now())
            .returning(Family)
        )
        if familia is None:
            if db.get(Family, family_id) is None:
                raise HTTPException(status_code=404, detail="Família não encontrada.")
            raise HTTPException(status_code=409, detail="A família foi alterada por outro usuário. Atualize a lista antes de editar novamente.")
        total = db.scalar(select(func.count(Produto.id_produto)).where(Produto.family_id == family_id))
        resposta = FamilyRead.model_validate(familia).model_copy(update={"product_count": total})
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Já existe uma família cadastrada com este código.") from exc
    return resposta


@router.delete("/{family_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_familia(
    family_id: UUID,
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
    db: Session = Depends(get_db),
):
    # DELETE direto: não permite que o ORM desvincule produtos automaticamente.
    # As FKs também protegem contra vínculos criados durante a operação.
    try:
        removida = db.scalar(
            delete(Family).where(
                Family.id == family_id,
                ~select(Produto.id_produto).where(Produto.family_id == family_id).exists(),
                ~select(TempoSetupFamilia.id_tempo_setup).where(or_(
                    TempoSetupFamilia.familia_origem_id == family_id,
                    TempoSetupFamilia.familia_destino_id == family_id,
                )).exists(),
            ).returning(Family.id)
        )
        if removida is None:
            if db.get(Family, family_id) is None:
                raise HTTPException(status_code=404, detail="Família não encontrada.")
            raise HTTPException(status_code=409, detail="A família possui produtos ou tempos de setup vinculados e não pode ser excluída.")
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) in {"23503", "23001"} or getattr(exc.orig, "pgcode", None) in {"23503", "23001"}:
            raise HTTPException(status_code=409, detail="A família possui registros vinculados e não pode ser excluída.") from exc
        raise
