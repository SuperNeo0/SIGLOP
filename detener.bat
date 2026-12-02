@echo off
setlocal
cd /d "%~dp0"
echo Deteniendo SIGLOP (se conservan los datos)...
docker compose down
if errorlevel 1 echo ERROR: No se pudieron detener los servicios.
pause
endlocal
