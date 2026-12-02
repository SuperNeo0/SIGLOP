# SIGLOP Frontend

Aplicación React + TypeScript + Vite para el panel de operaciones portuarias.

- Desarrollo local: `npm install` y `npm run dev`.
- Construcción: `npm run build`.
- En el despliegue integrado, Docker construye el frontend y Nginx sirve los archivos estáticos en `http://localhost:5173`.
- El frontend consume el API Gateway mediante `/api`.
