"""Prueba de integración del flujo Operations -> Inventory a través del Gateway.

Ejecutar con el entorno SIGLOP levantado: python scripts/prueba_integracion.py
"""
import json
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from uuid import uuid4

BASE = "http://localhost:3000"
CONTAINER_CODE = "MSCU-482190-3"

def request(path, method="GET", payload=None):
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        BASE + path, data=data, method=method,
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code}: {body}") from exc

def main():
    status, health = request("/api/health")
    if status != 200 or health.get("gateway") != "online":
        raise SystemExit("API Gateway no está disponible")
    status, rows = request("/api/inventory/inventory/containers?search=" + urllib.parse.quote(CONTAINER_CODE))
    container = next((row for row in rows if row.get("code") == CONTAINER_CODE), None)
    if not container:
        raise SystemExit(f"No existe el contenedor de demostración {CONTAINER_CODE}")
    if container["status"] in ("Despachado", "En operación"):
        raise SystemExit(f"El contenedor no está libre: {container['status']}. Restáuralo a 'En patio' y repite.")

    reference = "OP-QA-" + uuid4().hex[:8].upper()
    payload = {
        "reference": reference, "kind": "Traslado", "vessel": "MV SIGLOP QA",
        "berth": "Muelle 2", "scheduled_at": datetime.now().replace(microsecond=0).isoformat(),
        "responsible": "Prueba de integración", "container_code": CONTAINER_CODE,
    }
    _, operation = request("/api/operations/operations", "POST", payload)
    _, rows = request("/api/inventory/inventory/containers?search=" + urllib.parse.quote(CONTAINER_CODE))
    current = next(row for row in rows if row.get("code") == CONTAINER_CODE)
    assert current["status"] == "En operación", current["status"]

    request(f"/api/operations/operations/{operation['id']}", "PATCH", {"status": "Finalizada"})
    _, rows = request("/api/inventory/inventory/containers?search=" + urllib.parse.quote(CONTAINER_CODE))
    current = next(row for row in rows if row.get("code") == CONTAINER_CODE)
    assert current["status"] == "En patio", current["status"]
    print("PRUEBA SUPERADA: Gateway enruta y Operations sincroniza el contenedor con Inventory por HTTP.")
    print(f"Operación creada y finalizada: {reference}")

if __name__ == "__main__":
    main()
