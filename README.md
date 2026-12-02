# SIGLOP · Sistema Integral de Gestión de Logística Portuaria 
Proyecto académico

Instituto Tecnológico Superior Progreso

Programación Web

Docente

Mtro. Ulises Morales Ramírez

Alumnos

Irineo Córdova Pech

Nelinda Gutiérrez Calderón

SuperNeo

SIGLOP es una plataforma académica para gestionar procesos operativos de una terminal portuaria: contenedores, inventario de patio, operaciones, muelles y maniobras.

## 1. Tecnologías

- Frontend: React 18, TypeScript, Vite y Nginx.
- Backend: Python 3.12 y FastAPI.
- API Gateway: FastAPI y HTTPX.
- Persistencia: MariaDB 11.4 y SQLAlchemy.
- Contenedores: Docker y Docker Compose.

## 2. Arquitectura

El sistema está compuesto por Frontend, API Gateway, Auth Service, Inventory Service y Operations Service. El navegador accede al frontend por el puerto `5173`. Nginx reenvía las solicitudes `/api/` al Gateway en el puerto `3000`. El Gateway comunica las solicitudes a los microservicios dentro de la red privada de Docker.

Operations consulta Inventory mediante HTTP para validar contenedores y sincronizar sus estados. Cada microservicio utiliza un esquema y usuario de MariaDB propios (`db_auth`, `db_inventory` y `db_operations`). Los tres esquemas comparten una instancia MariaDB.

Consulta el diagrama completo en [`docs/arquitectura.md`](docs/arquitectura.md).

## 3. Requisitos

- Windows 10/11 de 64 bits (para los archivos `.bat`).
- Docker Desktop instalado y ejecutándose, con Docker Compose v2.
- Git, si se clona el repositorio.
- Conexión a Internet durante la primera construcción para descargar imágenes e instalar dependencias.

No necesitas instalar Python, Node.js ni MariaDB en Windows para ejecutar la versión Dockerizada.

## 4. Obtener el proyecto

Con Git:

```bash
git clone https://github.com/SuperNeo0/SIGLOP
cd SIGLOP
```

O descarga el ZIP del repositorio y extrae la carpeta `SIGLOP`.

## 5. Configurar variables de entorno

En Windows CMD:

```bat
copy .env.example .env
notepad .env
```

En PowerShell:

```powershell
Copy-Item .env.example .env
notepad .env
```

Edita `.env` y reemplaza todos los valores de ejemplo. Debes definir:

| Variable | Uso |
|---|---|
| `MARIADB_ROOT_PASSWORD` | Contraseña administrativa de MariaDB. |
| `AUTH_DB_PASSWORD` | Contraseña del usuario SQL de Auth. |
| `INVENTORY_DB_PASSWORD` | Contraseña del usuario SQL de Inventory. |
| `OPERATIONS_DB_PASSWORD` | Contraseña del usuario SQL de Operations. |
| `JWT_SECRET` | Clave secreta para firmar tokens JWT; usa al menos 32 caracteres aleatorios. |
| `BOOTSTRAP_ADMIN_USERNAME` | Nombre de usuario del administrador inicial. |
| `BOOTSTRAP_ADMIN_EMAIL` | Correo del administrador inicial. |
| `BOOTSTRAP_ADMIN_PASSWORD` | Contraseña inicial del administrador (mínimo 8 caracteres). |
| `BOOTSTRAP_ADMIN_FULL_NAME` | Nombre visible del administrador. |

Usa valores propios, no publiques `.env` y no compartas las contraseñas. El `.gitignore` excluye este archivo. Si el repositorio se hará público, verifica que no se hayan subido secretos en commits anteriores.

## 6. Iniciar el sistema

### Opción A: Windows con un solo comando

Haz doble clic en `iniciar.bat`. El script comprueba Docker, crea `.env` desde la plantilla si hace falta, valida Compose y ejecuta la construcción e inicio de los contenedores.

### Opción B: terminal

```bash
docker compose config --quiet
docker compose up --build -d
```

La primera ejecución puede tardar varios minutos. Auth crea los roles iniciales y, si se configuraron las cuatro variables `BOOTSTRAP_ADMIN_*`, crea el administrador inicial cuando todavía no existe. No hay una contraseña universal predefinida.

## 7. Comprobar el estado

```bash
docker compose ps
docker compose logs -f
```

Para consultar los logs de un servicio concreto:

```bash
docker compose logs -f api-gateway
docker compose logs -f auth-service
docker compose logs -f inventory-service
docker compose logs -f operations-service
docker compose logs -f frontend
docker compose logs -f mariadb
```

También puedes ejecutar `verificar.bat`.

## 8. Direcciones locales y puertos

| Componente | Dirección desde Windows |
|---|---|
| Portal web | http://localhost:5173 |
| API Gateway | http://localhost:3000 |
| Swagger del Gateway | http://localhost:3000/docs |
| OpenAPI JSON del Gateway | http://localhost:3000/openapi.json |
| Salud agregada | http://localhost:3000/api/health |
| MariaDB | `127.0.0.1:3307` |

Los puertos `3001`, `3002` y `3003` de los microservicios son internos de Docker y no están publicados en Windows. El puerto `3306` de MariaDB también es interno; el puerto host publicado para administración local es `3307`.

## 9. Documentación de API

La documentación de rutas del Gateway está en [`docs/ENDPOINTS.md`](docs/ENDPOINTS.md). La colección de Postman se encuentra en [`docs/SIGLOP.postman_collection.json`](docs/SIGLOP.postman_collection.json).

Swagger está habilitado en el Gateway (`/docs`). Debido a que el Gateway usa una ruta proxy genérica, su Swagger no expande automáticamente los modelos y parámetros específicos de cada microservicio; consulta también la colección Postman y los documentos de endpoints.

## 10. Bases de datos e inicialización

Durante la primera inicialización del volumen, MariaDB ejecuta `database/00-create-users.sh`, que crea las bases `db_auth`, `db_inventory` y `db_operations`, junto con sus usuarios SQL, tomando las contraseñas desde las variables de entorno de Compose. Las tablas de cada servicio se crean desde su propio código al iniciar.

Los scripts de inicialización de MariaDB se ejecutan únicamente cuando el volumen de datos está vacío. Si modificas una contraseña en `.env` después de que MariaDB ya fue inicializada, el cambio no se aplica automáticamente al usuario existente: debes actualizarlo dentro de MariaDB o recrear el volumen.

**Advertencia:** el comando siguiente elimina permanentemente los datos almacenados en el volumen local:

```bash
docker compose down -v
```

Para detener el sistema sin borrar datos:

```bash
docker compose down
```

## 11. Ejecución individual para desarrollo

La forma recomendada de ejecutar el sistema completo es Docker Compose. Para trabajar en un microservicio fuera de Docker, configura las variables `DATABASE_URL` y las URLs de los servicios dependientes para apuntar a recursos accesibles desde el host. Instala las dependencias desde el `requirements.txt` del servicio y ejecuta Uvicorn desde la carpeta de ese servicio. Los puertos internos de Docker no están publicados en el host, por lo que no se puede asumir que `localhost:3001`, `3002` o `3003` estén disponibles.

Para frontend aislado: instala Node.js 22 o superior, entra a `frontend`, ejecuta `npm install` y después `npm run dev`. La configuración de desarrollo debe apuntar a un Gateway accesible desde el host.

## 12. Pruebas de integración

Con Docker Compose iniciado, ejecuta desde la raíz:

```bash
python -m pip install requests
python scripts/prueba_integracion.py
```

El script realiza comprobaciones del flujo de operación e inventario. Consulta el propio script para conocer los datos de prueba y requisitos previos.

## 13. Detener y reiniciar

- `detener.bat` o `docker compose down`: detiene y elimina los contenedores, conserva el volumen de datos.
- `docker compose up -d`: vuelve a iniciar los servicios existentes.
- `docker compose up --build -d`: reconstruye imágenes e inicia el sistema.
- `docker compose down -v`: elimina también el volumen y todos los datos locales.

## 14. Seguridad y alcance

Este proyecto está preparado para demostración académica y desarrollo local, no para exposición directa a Internet ni producción. Antes de un despliegue real se requiere, entre otros aspectos, TLS, gestión de secretos, revisión de autorización en todos los endpoints, endurecimiento de CORS y rate limiting, auditoría, respaldos y pruebas de seguridad.
