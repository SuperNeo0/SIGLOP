import os

import httpx

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

# --------------------------------------------------
# PROTECCIÓN CONTRA FUERZA BRUTA
# --------------------------------------------------

limiter = Limiter(
    key_func=get_remote_address,
    storage_uri="memory://",
    headers_enabled=True
)

app = FastAPI(
    title="SIGLOP API Gateway",
    version="1.0.0",
    description="Punto de acceso unificado a los servicios de SIGLOP."
)
app.state.limiter = limiter

app.add_exception_handler(
    RateLimitExceeded,
    _rate_limit_exceeded_handler
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=False,
    allow_methods=[
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE"
    ],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "Accept"
    ]
)


# --------------------------------------------------
# CONFIGURACIÓN DE LOS MICROSERVICIOS
# --------------------------------------------------

SERVICES = {
    "auth": os.getenv(
        "AUTH_SERVICE_URL",
        "http://auth-service:3001"
    ),
    "inventory": os.getenv(
        "INVENTORY_SERVICE_URL",
        "http://inventory-service:3002"
    ),
    "operations": os.getenv(
        "OPERATIONS_SERVICE_URL",
        "http://operations-service:3003"
    )
}


# --------------------------------------------------
# ENDPOINT DE SALUD DEL GATEWAY
# --------------------------------------------------

@app.get("/health")
def health():
    return {
        "service": "api-gateway",
        "status": "ok",
        "system": "SIGLOP"
    }


@app.get("/api/health")
async def all_health():

    result = {}

    async with httpx.AsyncClient(timeout=4) as client:

        for name, url in SERVICES.items():

            try:
                response = await client.get(
                    f"{url}/health"
                )

                result[name] = (
                    "online"
                    if response.is_success
                    else "degraded"
                )

            except httpx.RequestError:
                result[name] = "offline"

    return {
        "gateway": "online",
        "services": result
    }


# --------------------------------------------------
# AUTORIZACIÓN CENTRALIZADA POR ROLES
# --------------------------------------------------

def check_permissions(service: str, path: str, method: str, role: str):

    clean_path = path.strip("/")
    method = method.upper()

    ADMIN = "Administrador"
    SUPERVISOR = "Supervisor"
    OPERATOR = "Operador"

    # ----------------------------------------------
    # AUTH SERVICE
    # ----------------------------------------------

    if service == "auth":

        # Administración de usuarios
        if clean_path == "users" or clean_path.startswith("users/"):
            return role == ADMIN

        # Administración de roles
        if clean_path == "roles" or clean_path.startswith("roles/"):
            return role == ADMIN

        # Registro de usuarios: solo administrador
        if clean_path == "auth/register":
            return method == "POST" and role == ADMIN

        # Consultar información propia o verificar token
        if clean_path in ("auth/me", "auth/verify"):
            return method == "GET"

        # Cualquier otra ruta no autorizada
        return False

    # ----------------------------------------------
    # INVENTORY SERVICE
    # ----------------------------------------------

    if service == "inventory":

        # Resumen del inventario
        if clean_path == "inventory/summary":
            return method == "GET"

        # Administración de contenedores
        if (
            clean_path == "inventory/containers"
            or clean_path.startswith("inventory/containers/")
        ):

            if method == "GET":
                return role in (ADMIN, SUPERVISOR, OPERATOR)

            if method in ("POST", "PATCH", "PUT"):
                return role in (ADMIN, SUPERVISOR)

            if method == "DELETE":
                return role == ADMIN

        return False
    # Historial de auditoría: solo Administrador y Supervisor.
    if clean_path == "operations/history":
        return method == "GET" and role in (ADMIN, SUPERVISOR)

    # ----------------------------------------------
    # OPERATIONS SERVICE
    # ----------------------------------------------

    if service == "operations":


        # Resumen de operaciones
        if clean_path == "operations/summary":
            return method == "GET"

        # Administración de operaciones
        if (
            clean_path == "operations"
            or clean_path.startswith("operations/")
        ):

            if method == "GET":
                return role in (ADMIN, SUPERVISOR, OPERATOR)

            if method == "POST":
                return role in (ADMIN, SUPERVISOR, OPERATOR)

            if method in ("PATCH", "PUT"):
                return role in (ADMIN, SUPERVISOR)

            if method == "DELETE":
                return role == ADMIN

        return False

    return False


# --------------------------------------------------
# PROXY PRINCIPAL
# --------------------------------------------------

@app.api_route(
    "/api/{service}/{path:path}",
    methods=["GET", "POST", "PUT", "PATCH", "DELETE"]
)
@limiter.limit(
    "5/minute",
    exempt_when=lambda request: not (
        request.url.path == "/api/auth/auth/login"
        and request.method.upper() == "POST"
    )
)
async def proxy(service: str, path: str, request: Request):

    # Verificar que el servicio exista
    if service not in SERVICES:

        return JSONResponse(
            {"detail": "Servicio no encontrado"},
            status_code=404
        )

    # ----------------------------------------------
    # EXCEPCIÓN: LOGIN PÚBLICO
    # ----------------------------------------------

    clean_path = path.strip("/")

    is_public_login = (
        service == "auth"
        and clean_path == "auth/login"
        and request.method == "POST"
    )

    # ----------------------------------------------
    # VALIDACIÓN DEL TOKEN
    # ----------------------------------------------

    role = None
    authenticated_username = None

    if not is_public_login:

        authorization = request.headers.get("Authorization")

        if not authorization:

            return JSONResponse(
                {"detail": "Se requiere autenticación"},
                status_code=401
            )

        # Consultar Auth Service para verificar el JWT
        try:

            async with httpx.AsyncClient(timeout=5) as auth_client:

                verification = await auth_client.get(
                    f"{SERVICES['auth']}/auth/verify",
                    headers={
                        "Authorization": authorization
                    }
                )

        except httpx.RequestError:

            return JSONResponse(
                {"detail": "No se pudo validar la autenticación"},
                status_code=503
            )

        if verification.status_code in (401, 403):

            return JSONResponse(
                {"detail": "Token inválido o sesión no autorizada"},
                status_code=401
            )

        if not verification.is_success:

            return JSONResponse(
                {"detail": "El servicio de autenticación no está disponible"},
                status_code=503
            )

        try:

            authenticated_user = verification.json()

            role = authenticated_user.get("role")
            authenticated_username = authenticated_user.get("username")

            if not authenticated_username:
                return JSONResponse(
                    {"detail": "No se pudo identificar al usuario autenticado"},
                    status_code=503
                )

        except ValueError:

            return JSONResponse(
                {"detail": "Respuesta inválida del servicio de autenticación"},
                status_code=503
            )

        # ------------------------------------------
        # VALIDACIÓN DE PERMISOS
        # ------------------------------------------

        allowed = check_permissions(
            service=service,
            path=path,
            method=request.method,
            role=role
        )

        if not allowed:

            return JSONResponse(
                {
                    "detail": "No tienes permisos para realizar esta operación",
                    "role": role
                },
                status_code=403
            )

    # ----------------------------------------------
    # COMUNICACIÓN CON EL MICROSERVICIO
    # ----------------------------------------------

    url = f"{SERVICES[service]}/{path}"

    body = await request.body()

    headers = {
        key: value
        for key, value in request.headers.items()
        if key.lower() not in (
            "host",
            "content-length",
            "connection",
            "x-siglop-actor"
        )
    }

    # La identidad se obtiene del Auth Service verificado.
    # Nunca se acepta el nombre de usuario enviado por el cliente.
    if service == "operations" and authenticated_username:
        headers["X-SIGLOP-Actor"] = authenticated_username

    try:

        async with httpx.AsyncClient(timeout=30) as client:

            response = await client.request(
                method=request.method,
                url=url,
                params=request.query_params,
                content=body,
                headers=headers
            )

    except httpx.RequestError:

        return JSONResponse(
            {"detail": "Servicio temporalmente no disponible"},
            status_code=503
        )

    return Response(
        content=response.content,
        status_code=response.status_code,
        headers={
            key: value
            for key, value in response.headers.items()
            if key.lower() == "content-type"
        }
    )