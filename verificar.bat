@echo off
setlocal
cd /d "%~dp0"
echo ===== CONTENEDORES SIGLOP =====
docker compose ps
echo.
echo ===== ENDPOINTS =====
echo Frontend:    http://localhost:5173
echo Gateway:     http://localhost:3000/docs
echo Salud:       http://localhost:3000/api/health
echo.
echo ===== RESPUESTA DE SALUD =====
curl -s http://localhost:3000/api/health
echo.
pause
endlocal
