from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_profiles
from app.schemas.indicadores import IndicadoresResponse
from app.services.indicadores_producao import consultar_indicadores

router = APIRouter(dependencies=[Depends(require_profiles("PLANEJADOR"))])


@router.get("", response_model=IndicadoresResponse)
def obter_indicadores(
    data_inicio: date | None = None,
    data_fim: date | None = None,
    db: Session = Depends(get_db),
):
    if data_inicio is not None and data_fim is not None and data_inicio > data_fim:
        raise HTTPException(422, "A data inicial não pode ser posterior à data final.")
    return consultar_indicadores(db, data_inicio, data_fim)
