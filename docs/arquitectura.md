# Arquitectura de SIGLOP

SIGLOP se ejecuta con Docker Compose. El navegador accede al frontend publicado en `localhost:5173`; Nginx sirve la aplicación React y reenvía las solicitudes `/api/` al API Gateway. El Gateway es el único backend publicado en el host. Los microservicios se comunican por la red interna de Docker.

```mermaid
flowchart TB
    U[Usuario / Navegador]
    FE[Frontend React + Nginx\nHost: 5173 → Contenedor: 80]
    GW[API Gateway · FastAPI\nHost: 3000 → Contenedor: 3000]
    AU[Auth Service · FastAPI\nContenedor: 3001]
    IN[Inventory Service · FastAPI\nContenedor: 3002]
    OP[Operations Service · FastAPI\nContenedor: 3003]
    DB[(MariaDB 11.4\nHost: 3307 → Contenedor: 3306)]
    DA[(db_auth)]
    DI[(db_inventory)]
    DO[(db_operations)]
    U -->|HTTP| FE
    FE -->|/api/* vía Nginx| GW
    GW -->|HTTP| AU
    GW -->|HTTP| IN
    GW -->|HTTP| OP
    OP -->|HTTP: validación y cambios de contenedor| IN
    AU -->|auth_user| DA
    IN -->|inventory_user| DI
    OP -->|operations_user| DO
    DA --- DB
    DI --- DB
    DO --- DB
```

## Servicios, puertos y responsabilidades

| Componente | Puerto del host | Puerto del contenedor | Responsabilidad |
|---|---:|---:|---|
| Frontend (Nginx) | `127.0.0.1:5173` | 80 | Interfaz React y proxy `/api/` al Gateway. |
| API Gateway | `127.0.0.1:3000` | 3000 | Entrada HTTP, proxy, validación JWT y control de permisos. |
| Auth Service | No publicado | 3001 | Usuarios, roles, autenticación y JWT. |
| Inventory Service | No publicado | 3002 | Contenedores, estados y datos de inventario. |
| Operations Service | No publicado | 3003 | Operaciones portuarias e historial de auditoría. |
| MariaDB | `127.0.0.1:3307` | 3306 | Motor de datos compartido con tres bases lógicas separadas. |

Todos los contenedores se conectan a la red predeterminada creada por Compose. Los puertos 3001, 3002 y 3003 son internos: no deben documentarse como accesibles desde Windows.

## Bases de datos

- `db_auth`, usuario `auth_user`: datos de autenticación y usuarios.
- `db_inventory`, usuario `inventory_user`: inventario de contenedores.
- `db_operations`, usuario `operations_user`: operaciones e historial.

Los tres esquemas están en la misma instancia MariaDB, pero cada servicio utiliza su propio usuario y esquema. Operations no consulta directamente las tablas de Inventory; utiliza HTTP.

## Variables y creación inicial

Las credenciales se leen de `.env`. Durante la primera inicialización del volumen, `database/00-create-users.sh` crea las tres bases y sus usuarios. MariaDB ejecuta los scripts de `/docker-entrypoint-initdb.d` solamente cuando el directorio de datos está vacío.

Si cambias las contraseñas después de crear el volumen, cambiar `.env` por sí solo no modifica los usuarios existentes. Actualiza las contraseñas en MariaDB o recrea el volumen (esto último elimina los datos).
