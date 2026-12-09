from uuid import UUID

from pydantic import AwareDatetime
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_db, require_profiles
from app.models.family import Family
from app.models.tempo_setup_familia import TempoSetupFamilia
from app.models.usuario import Usuario
from app.schemas.tempo_setup_familia import (
    TempoSetupFamiliaCreate,
    TempoSetupFamiliaResponse,
    TempoSetupFamiliaUpdate,
)


router = APIRouter(prefix="/tempos-setup", tags=["Tempos de setup entre famílias"])


@router.get("", response_model=list[TempoSetupFamiliaResponse])
def listar_tempos_setup(
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(TempoSetupFamilia)
        .options(
            joinedload(TempoSetupFamilia.familia_origem),
            joinedload(TempoSetupFamilia.familia_destino),
        )
        .order_by(TempoSetupFamilia.criado_em.desc())
    ).all()


@router.post(
    "",
    response_model=TempoSetupFamiliaResponse,
    status_code=status.HTTP_201_CREATED,
)
def cadastrar_tempo_setup(
    dados: TempoSetupFamiliaCreate,
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
    db: Session = Depends(get_db),
):
    familia_origem = db.get(Family, dados.familia_origem_id)
    if familia_origem is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Família de origem não encontrada.",
        )

    familia_destino = db.get(Family, dados.familia_destino_id)
    if familia_destino is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Família de destino não encontrada.",
        )

    existente = db.scalar(
        select(TempoSetupFamilia).where(
            TempoSetupFamilia.familia_origem_id == dados.familia_origem_id,
            TempoSetupFamilia.familia_destino_id == dados.familia_destino_id,
        )
    )
    if existente is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um tempo de setup configurado entre essas famílias.",
        )

    tempo_setup = TempoSetupFamilia(
        familia_origem_id=dados.familia_origem_id,
        familia_destino_id=dados.familia_destino_id,
        tempo_setup_minutos=dados.tempo_setup_minutos,
    )
    db.add(tempo_setup)

    try:
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não foi possível cadastrar o tempo de setup para essa combinação de famílias.",
        ) from erro

    db.refresh(tempo_setup)
    return tempo_setup


def _conflito_ou_ausencia(db: Session, id_tempo_setup: UUID) -> None:
    db.rollback()
    if db.get(TempoSetupFamilia, id_tempo_setup) is None:
        raise HTTPException(status_code=404, detail="Tempo de setup não encontrado.")
    raise HTTPException(status_code=409, detail="O tempo foi alterado por outro usuário. Atualize a lista e tente novamente.")


@router.put("/{id_tempo_setup}", response_model=TempoSetupFamiliaResponse)
def atualizar_tempo_setup(
    id_tempo_setup: UUID,
    dados: TempoSetupFamiliaUpdate,
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
    db: Session = Depends(get_db),
):
    # A direção permanece imutável. O timestamp da leitura evita sobrescritas de dados desatualizados.
    tempo = db.scalar(
        update(TempoSetupFamilia)
        .where(TempoSetupFamilia.id_tempo_setup == id_tempo_setup,
               TempoSetupFamilia.atualizado_em == dados.atualizado_em)
        .values(tempo_setup_minutos=dados.tempo_setup_minutos,
                atualizado_em=func.clock_timestamp())
        .returning(TempoSetupFamilia)
    )
    if tempo is None:
        _conflito_ou_ausencia(db, id_tempo_setup)
    resposta = TempoSetupFamiliaResponse.model_validate(tempo)
    db.commit()
    return resposta


@router.delete("/{id_tempo_setup}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_tempo_setup(
    id_tempo_setup: UUID,
    atualizado_em: AwareDatetime,
    _usuario: Usuario = Depends(require_profiles("PLANEJADOR")),
    db: Session = Depends(get_db),
):
    # Remove apenas a configuração atual, sem alterar sequências já armazenadas.
    try:
        removido = db.scalar(
            delete(TempoSetupFamilia)
            .where(TempoSetupFamilia.id_tempo_setup == id_tempo_setup,
                   TempoSetupFamilia.atualizado_em == atualizado_em)
            .returning(TempoSetupFamilia.id_tempo_setup)
        )
        if removido is None:
            _conflito_ou_ausencia(db, id_tempo_setup)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Não foi possível excluir este tempo de setup devido a vínculos existentes.") from exc
    return Response(status_code=204)
