# API pública de SIGLOP (API Gateway)

Base URL: `http://localhost:3000`. Las rutas indicadas aquí son las rutas expuestas por el Gateway; los prefijos dobles en Auth son intencionales porque el router interno de Auth utiliza `/auth`.

Excepto el inicio de sesión y los endpoints de salud, las rutas requieren `Authorization: Bearer <token>`. El Gateway verifica el JWT con Auth Service y aplica permisos por rol.

## Salud

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health` | Salud del Gateway. |
| GET | `/api/health` | Estado agregado de Auth, Inventory y Operations. |

## Auth

| Método | Ruta del Gateway | Descripción |
|---|---|---|
| POST | `/api/auth/auth/login` | Inicio de sesión. Formulario `application/x-www-form-urlencoded`: `username`, `password`. |
| GET | `/api/auth/auth/me` | Datos del usuario autenticado. |
| GET | `/api/auth/auth/verify` | Verificación del token para uso interno del Gateway. |
| POST | `/api/auth/auth/register` | Registro de usuario; sujeto a permisos del Gateway. |
| GET | `/api/auth/users/` | Listar usuarios (administrador). |
| POST | `/api/auth/users/` | Crear usuario (administrador). |
| PATCH | `/api/auth/users/{user_id}` | Actualizar usuario (administrador). |
| GET | `/api/auth/roles/` | Consultar roles. |
| POST | `/api/auth/roles/` | Crear rol; revisar permisos antes de habilitarlo en un entorno público. |

## Inventory

| Método | Ruta del Gateway | Descripción |
|---|---|---|
| GET | `/api/inventory/inventory/summary` | Indicadores del inventario. |
| GET | `/api/inventory/inventory/containers` | Listar contenedores; admite filtros implementados por el servicio. |
| POST | `/api/inventory/inventory/containers` | Registrar contenedor. |
| PATCH | `/api/inventory/inventory/containers/{item_id}` | Actualizar contenedor. |
| DELETE | `/api/inventory/inventory/containers/{item_id}` | Eliminar contenedor. |

## Operations

| Método | Ruta del Gateway | Descripción |
|---|---|---|
| GET | `/api/operations/operations/summary` | Indicadores de operaciones. |
| GET | `/api/operations/operations` | Listar operaciones. |
| POST | `/api/operations/operations` | Crear operación. |
| PATCH | `/api/operations/operations/{item_id}` | Actualizar operación. |
| DELETE | `/api/operations/operations/{item_id}` | Eliminar operación. |
| GET | `/api/operations/operations/history` | Consultar historial de auditoría; requiere rol autorizado. |

## Flujo inter-servicios

Cuando una operación incluye `container_code`, Operations consulta Inventory mediante HTTP para validar el contenedor y sincronizar su estado. La liberación aduanera actualiza el estado aduanero a través de Inventory. Una operación de tipo `Salida` requiere que el contenedor esté liberado. Al finalizar una operación compatible, Operations solicita a Inventory actualizar el estado del contenedor.

## Swagger y OpenAPI

- Gateway: `http://localhost:3000/docs` y `http://localhost:3000/openapi.json`.
- Los Swagger de los microservicios no están publicados en el host por diseño; pueden consultarse desde la red Docker o exponerse temporalmente solo para desarrollo.

El Gateway documenta su ruta proxy genérica, no genera automáticamente los esquemas detallados de cada microservicio. Por eso se incluye también `SIGLOP.postman_collection.json`.
