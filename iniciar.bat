@echo off
setlocal
cd /d "%~dp0"

echo ==========================================
echo          SIGLOP - INICIO DEL SISTEMA
echo ==========================================

where docker >nul 2>nul
if errorlevel 1 (
  echo ERROR: Docker no esta instalado o no esta en PATH.
  pause
  exit /b 1
)

docker info >nul 2>nul
if errorlevel 1 (
  echo ERROR: Docker Desktop no esta iniciado. Abre Docker Desktop y vuelve a ejecutar.
  pause
  exit /b 1
)

if not exist .env (
  if not exist .env.example (
    echo ERROR: No se encuentra .env.example.
    pause
    exit /b 1
  )
  copy .env.example .env >nul
  echo Se creo .env desde .env.example.
  echo IMPORTANTE: Edita .env y cambia todas las contrasenas antes de continuar.
  notepad .env
  echo Cuando termines de guardar .env, presiona una tecla.
  pause >nul
)

echo Validando configuracion...
docker compose config --quiet
if errorlevel 1 (
  echo ERROR: docker-compose.yml o .env contiene valores incorrectos.
  pause
  exit /b 1
)

echo Construyendo e iniciando servicios...
docker compose up --build -d
if errorlevel 1 (
  echo ERROR: No se pudo iniciar SIGLOP. Ejecuta: docker compose logs
  pause
  exit /b 1
)

echo.
echo SIGLOP se esta iniciando. Puede tardar unos minutos la primera vez.
echo Frontend:       http://localhost:5173
echo API Gateway:    http://localhost:3000
echo Swagger:        http://localhost:3000/docs
echo Salud:          http://localhost:3000/api/health
echo.
echo Comprueba el estado con verificar.bat
pause
endlocal
