from datetime import date

from pydantic import BaseModel


class IndicadoresSetupResponse(BaseModel):
    planejamentos_com_sugestao: int
    planejamentos_comparaveis: int
    planejamentos_com_previsao_manual: int
    aprovacoes_total: int
    aprovacoes_com_setup: int
    manual_minutos: int | None
    manual_comparavel_minutos: int | None
    sugerido_minutos: int | None
    sugerido_comparavel_minutos: int | None
    aprovado_minutos: int | None
    diferenca_minutos: int | None
    reducao_percentual: float | None


class IndicadoresPrazosResponse(BaseModel):
    total_concluidas: int
    dentro_prazo: int
    com_atraso: int
    sem_prazo: int
    sem_data_conclusao: int
    total_avaliavel: int
    percentual_dentro_prazo: float | None
    percentual_com_atraso: float | None


class IndicadoresResponse(BaseModel):
    data_inicio: date | None
    data_fim: date | None
    setup: IndicadoresSetupResponse
    prazos: IndicadoresPrazosResponse
