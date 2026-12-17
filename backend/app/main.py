
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.auth import router as auth_router
from app.api.routes.dashboard import router as dashboard_router
from app.api.routes.families import router as families_router
from app.api.routes.health import router as health_router
from app.api.routes.historico_producao import router as historico_producao_router
from app.api.routes.indicadores import router as indicadores_router
from app.api.routes.maquinas import router as maquinas_router
from app.api.routes.ordens_producao import router as ordens_producao_router
from app.api.routes.tempos_setup import router as tempos_setup_router
from app.api.routes.produtos import router as produtos_router
from app.api.routes.planejamentos import router as planejamentos_router
from app.api.routes.usuarios import router as usuarios_router

app = FastAPI(
    title="SetupFlow API",
    description="API do sistema de planejamento da produção.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router, prefix="/api")
app.include_router(historico_producao_router, prefix="/api/historico-producao", tags=["Histórico da produção"])
app.include_router(dashboard_router, prefix="/api/dashboard", tags=["Dashboard"])
app.include_router(indicadores_router, prefix="/api/indicadores", tags=["Indicadores"])
app.include_router(usuarios_router, prefix="/api/usuarios", tags=["Usuários"])
app.include_router(
    auth_router,
    prefix="/api/auth",
    tags=["Autenticação"],
)
app.include_router(
    produtos_router,
    prefix="/api/produtos",
    tags=["Produtos"],
)
app.include_router(
    maquinas_router,
    prefix="/api/maquinas",
    tags=["Máquinas"],
)
app.include_router(families_router, prefix="/api")
app.include_router(tempos_setup_router, prefix="/api")
app.include_router(
    ordens_producao_router,
    prefix="/api/ordens-producao",
    tags=["Ordens de produção"],
)

app.include_router(
    planejamentos_router,
    prefix="/api/planejamentos",
    tags=["Planejamentos"],
)
