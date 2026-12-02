from contextlib import asynccontextmanager
from app.routes.users import router as users_router
from fastapi import FastAPI

from app.database.connection import init_db
from app.routes.auth import router as auth_router
from app.routes.roles import router as roles_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="SIGLOP - Auth Service",
    description="Microservicio de autenticación y gestión de usuarios",
    version="1.0.0",
    lifespan=lifespan
)


@app.get("/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy",
        "service": "auth-service"
    }


app.include_router(auth_router)
app.include_router(roles_router)
app.include_router(users_router)