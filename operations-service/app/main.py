import json
import os
from datetime import datetime

import httpx
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from pydantic import BaseModel, field_validator
from sqlalchemy import DateTime, Integer, String, Text, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from .db import Base, get_db, init_db


app = FastAPI(
    title="SIGLOP · Operaciones de Terminal",
    version="1.0.0",
    description="Planificación de escalas, maniobras, carga y descarga portuaria.",
)


# ============================================================
# MODELOS DE BASE DE DATOS
# ============================================================

class Operation(Base):
    __tablename__ = "operations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    reference: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    kind: Mapped[str] = mapped_column(String(50))
    vessel: Mapped[str] = mapped_column(String(120))
    berth: Mapped[str] = mapped_column(String(60))
    scheduled_at: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(String(40), default="Programada")
    responsible: Mapped[str] = mapped_column(String(120))
    notes: Mapped[str] = mapped_column(Text, default="")
    container_code: Mapped[str | None] = mapped_column(
        String(30), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow
    )


class OperationHistory(Base):
    """Registro de auditoría independiente de la vida de la operación."""

    __tablename__ = "operation_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)

    # Sin ForeignKey: el historial debe conservarse al eliminar la operación.
    operation_id: Mapped[int | None] = mapped_column(
        Integer, nullable=True, index=True
    )
    operation_reference: Mapped[str] = mapped_column(
        String(32), nullable=False, index=True
    )
    action: Mapped[str] = mapped_column(String(30), nullable=False)
    field_changed: Mapped[str] = mapped_column(String(60), nullable=False)
    old_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    new_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    performed_by: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, index=True
    )


# ============================================================
# ESQUEMAS DE ENTRADA
# ============================================================

class OperationIn(BaseModel):
    reference: str
    kind: str
    vessel: str
    berth: str
    scheduled_at: datetime
    status: str = "Programada"
    responsible: str
    notes: str = ""
    container_code: str | None = None

    @field_validator("kind")
    @classmethod
    def validate_kind(cls, value: str) -> str:
        allowed = {
            "Arribo",
            "Entrada",
            "Descarga",
            "Carga",
            "Traslado",
            "Liberación aduanera",
            "Salida",
        }
        if value not in allowed:
            raise ValueError(
                f"Tipo de operación no válido. Use: {', '.join(sorted(allowed))}"
            )
        return value


class OperationPatch(BaseModel):
    status: str | None = None
    berth: str | None = None
    scheduled_at: datetime | None = None
    responsible: str | None = None
    notes: str | None = None


# ============================================================
# INICIALIZACIÓN Y FUNCIONES GENERALES
# ============================================================

@app.on_event("startup")
def startup():
    init_db()

    with next(get_db()) as db:
        if db.query(Operation).count() == 0:
            db.add_all(
                [
                    Operation(
                        reference="OP-2026-001",
                        kind="Descarga",
                        vessel="MV Costa Maya",
                        berth="Muelle 1",
                        scheduled_at=datetime(2026, 12, 2, 8, 0),
                        status="En ejecución",
                        responsible="Laura Méndez",
                        notes="Descarga de mercancía general",
                    ),
                    Operation(
                        reference="OP-2026-002",
                        kind="Arribo",
                        vessel="Atlantic Star",
                        berth="Muelle 3",
                        scheduled_at=datetime(2026, 12, 2, 14, 30),
                        status="Programada",
                        responsible="Carlos Pech",
                    ),
                    Operation(
                        reference="OP-2026-003",
                        kind="Carga",
                        vessel="Mar del Sur",
                        berth="Muelle 2",
                        scheduled_at=datetime(2026, 12, 3, 9, 0),
                        status="Programada",
                        responsible="Ana Canto",
                    ),
                ]
            )
            db.commit()


@app.get("/health")
def health():
    return {"service": "operations-service", "status": "ok"}


def serialize(operation: Operation) -> dict:
    return {
        "id": operation.id,
        "reference": operation.reference,
        "kind": operation.kind,
        "vessel": operation.vessel,
        "berth": operation.berth,
        "scheduled_at": operation.scheduled_at.isoformat(),
        "status": operation.status,
        "responsible": operation.responsible,
        "notes": operation.notes,
        "container_code": operation.container_code,
        "created_at": operation.created_at.isoformat() if operation.created_at else None,
    }


# ============================================================
# FUNCIONES AUXILIARES DE AUDITORÍA
# ============================================================

def get_actor(request: Request) -> str:
    """Obtiene el usuario verificado que transmite el API Gateway."""
    actor = request.headers.get("X-SIGLOP-Actor", "").strip()
    return actor or "usuario_no_identificado"


def audit_value(value):
    """Convierte los valores a texto para almacenarlos en el historial."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False, default=str)
    return str(value)


def register_history(
    db: Session,
    operation: Operation,
    action: str,
    field_changed: str,
    old_value,
    new_value,
    actor: str,
) -> OperationHistory:
    """Agrega un evento de auditoría a la transacción actual."""
    event = OperationHistory(
        operation_id=operation.id,
        operation_reference=operation.reference,
        action=action,
        field_changed=field_changed,
        old_value=audit_value(old_value),
        new_value=audit_value(new_value),
        performed_by=actor,
    )
    db.add(event)
    return event


# ============================================================
# CONSULTAS DE OPERACIONES E HISTORIAL
# ============================================================

@app.get("/operations/summary")
def summary(db: Session = Depends(get_db)):
    rows = db.scalars(select(Operation)).all()
    return {
        "total": len(rows),
        "active": sum(item.status == "En ejecución" for item in rows),
        "scheduled": sum(item.status == "Programada" for item in rows),
        "completed": sum(item.status == "Finalizada" for item in rows),
    }


@app.get("/operations")
def list_ops(db: Session = Depends(get_db)):
    operations = db.scalars(
        select(Operation).order_by(Operation.scheduled_at)
    ).all()
    return [serialize(item) for item in operations]


@app.get("/operations/history")
def list_history(
    limit: int = Query(default=100, ge=1, le=500),
    reference: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    statement = select(OperationHistory)

    if reference:
        statement = statement.where(
            OperationHistory.operation_reference == reference
        )

    statement = statement.order_by(
        OperationHistory.created_at.desc(),
        OperationHistory.id.desc(),
    ).limit(limit)

    records = db.scalars(statement).all()
    return [
        {
            "id": item.id,
            "operation_id": item.operation_id,
            "reference": item.operation_reference,
            "action": item.action,
            "field_changed": item.field_changed,
            "old_value": item.old_value,
            "new_value": item.new_value,
            "performed_by": item.performed_by,
            "created_at": item.created_at.isoformat(),
        }
        for item in records
    ]


# ============================================================
# COMUNICACIÓN CON INVENTORY SERVICE
# ============================================================

def validate_and_reserve_container(container_code: str):
    """Consulta Inventory Service por HTTP; no accede a su base de datos."""
    inventory_url = os.getenv(
        "INVENTORY_SERVICE_URL", "http://inventory-service:3002"
    ).rstrip("/")

    try:
        with httpx.Client(timeout=4.0) as client:
            response = client.get(
                f"{inventory_url}/inventory/containers",
                params={"search": container_code},
            )
            response.raise_for_status()
            matches = response.json()
            container = next(
                (item for item in matches if item.get("code") == container_code),
                None,
            )

            if container is None:
                raise HTTPException(
                    404, "El contenedor indicado no existe en Inventario"
                )
            if container.get("status") in ["Despachado", "En operación"]:
                raise HTTPException(
                    409,
                    "El contenedor no está disponible para otra operación",
                )
            return container

    except HTTPException:
        raise
    except httpx.HTTPError as exc:
        raise HTTPException(
            503,
            "Inventario no está disponible; la operación no fue registrada",
        ) from exc


def update_inventory_status(container_code: str, status: str):
    inventory_url = os.getenv(
        "INVENTORY_SERVICE_URL", "http://inventory-service:3002"
    ).rstrip("/")

    try:
        with httpx.Client(timeout=4.0) as client:
            response = client.get(
                f"{inventory_url}/inventory/containers",
                params={"search": container_code},
            )
            response.raise_for_status()
            container = next(
                (
                    item
                    for item in response.json()
                    if item.get("code") == container_code
                ),
                None,
            )

            if container is None:
                raise HTTPException(
                    404, "El contenedor ya no existe en Inventario"
                )

            changed = client.patch(
                f"{inventory_url}/inventory/containers/{container['id']}",
                json={"status": status},
            )
            changed.raise_for_status()

    except HTTPException:
        raise
    except httpx.HTTPError as exc:
        raise HTTPException(
            503,
            "No fue posible sincronizar el estado del contenedor con Inventario",
        ) from exc


def apply_port_workflow(container_code: str, kind: str):
    """Aplica transiciones de negocio mediante Inventory Service (HTTP)."""
    inventory_url = os.getenv(
        "INVENTORY_SERVICE_URL", "http://inventory-service:3002"
    ).rstrip("/")

    try:
        with httpx.Client(timeout=4.0) as client:
            response = client.get(
                f"{inventory_url}/inventory/containers",
                params={"search": container_code},
            )
            response.raise_for_status()
            container = next(
                (
                    item
                    for item in response.json()
                    if item.get("code") == container_code
                ),
                None,
            )

            if container is None:
                raise HTTPException(404, "Contenedor no encontrado")

            patch = {}

            if kind in ["Arribo", "Entrada", "Descarga"]:
                if container.get("status") == "Despachado":
                    raise HTTPException(
                        409,
                        "Un contenedor despachado no puede ingresar sin un nuevo registro",
                    )
                patch = {"status": "En patio"}

            elif kind == "Liberación aduanera":
                if container.get("customs_status") == "Liberada":
                    raise HTTPException(
                        409,
                        "El contenedor ya cuenta con liberación aduanera",
                    )
                patch = {"customs_status": "Liberada"}

            elif kind == "Salida":
                if container.get("customs_status") != "Liberada":
                    raise HTTPException(
                        409,
                        "No se permite la salida: falta la liberación aduanera",
                    )
                patch = {"status": "Despachado"}

            elif kind in ["Carga", "Traslado"]:
                if container.get("status") == "Despachado":
                    raise HTTPException(409, "El contenedor ya fue despachado")
                patch = {"status": "En operación"}

            if patch:
                changed = client.patch(
                    f"{inventory_url}/inventory/containers/{container['id']}",
                    json=patch,
                )
                changed.raise_for_status()

    except HTTPException:
        raise
    except httpx.HTTPError as exc:
        raise HTTPException(
            503,
            "Inventario no está disponible; no se pudo completar el flujo portuario",
        ) from exc


# ============================================================
# CREAR OPERACIÓN
# ============================================================

@app.post("/operations", status_code=201)
def create(
    data: OperationIn,
    request: Request,
    db: Session = Depends(get_db),
):
    existing = db.scalar(
        select(Operation).where(Operation.reference == data.reference)
    )
    if existing:
        raise HTTPException(409, "La referencia ya existe")

    container = None
    if data.container_code:
        container = validate_and_reserve_container(data.container_code)
        if data.kind == "Salida" and container.get("customs_status") != "Liberada":
            raise HTTPException(
                409,
                "No se permite la salida: falta la liberación aduanera",
            )

    operation = Operation(**data.model_dump())
    db.add(operation)
    actor = get_actor(request)
    history_event = None

    try:
        # Obtiene el ID antes de crear el registro de auditoría.
        db.flush()

        history_event = register_history(
            db=db,
            operation=operation,
            action="CREADA",
            field_changed="registro",
            old_value=None,
            new_value=json.dumps(
                serialize(operation),
                ensure_ascii=False,
                default=str,
            ),
            actor=actor,
        )

        db.commit()
        db.refresh(operation)

    except Exception:
        db.rollback()
        raise

    # Se aplica el cambio en Inventario después de guardar la operación.
    # Si el flujo de inventario falla, se compensa eliminando operación e historial.
    if data.container_code:
        try:
            apply_port_workflow(data.container_code, data.kind)
        except HTTPException:
            db.delete(operation)
            if history_event is not None:
                db.delete(history_event)
            db.commit()
            raise

    return serialize(operation)


# ============================================================
# ACTUALIZAR OPERACIÓN
# ============================================================

@app.patch("/operations/{item_id}")
def update(
    item_id: int,
    data: OperationPatch,
    request: Request,
    db: Session = Depends(get_db),
):
    operation = db.get(Operation, item_id)
    if operation is None:
        raise HTTPException(404, "Operación no encontrada")

    changes = data.model_dump(exclude_unset=True)
    if not changes:
        return serialize(operation)

    # Los campos de este PATCH no aceptan valores nulos en la base de datos.
    if any(value is None for value in changes.values()):
        raise HTTPException(422, "Los campos enviados no pueden contener null")

    # Registra únicamente los campos cuyo valor realmente cambia.
    old_values = {}
    new_values = {}
    for field, new_value in changes.items():
        old_value = getattr(operation, field)
        if old_value != new_value:
            old_values[field] = old_value
            new_values[field] = new_value

    if not new_values:
        return serialize(operation)

    actor = get_actor(request)
    inventory_was_updated = False

    should_finish_container_work = (
        operation.container_code is not None
        and operation.kind in ["Carga", "Traslado"]
        and operation.status != "Finalizada"
        and new_values.get("status") == "Finalizada"
    )

    if should_finish_container_work:
        update_inventory_status(operation.container_code, "En patio")
        inventory_was_updated = True

    try:
        for field, new_value in new_values.items():
            setattr(operation, field, new_value)

            register_history(
                db=db,
                operation=operation,
                action="ACTUALIZADA",
                field_changed=field,
                old_value=old_values[field],
                new_value=new_value,
                actor=actor,
            )

        db.commit()
        db.refresh(operation)

    except Exception:
        db.rollback()
        if inventory_was_updated and operation.container_code:
            try:
                update_inventory_status(operation.container_code, "En operación")
            except HTTPException:
                # Se conserva el error original; el log permitirá diagnosticar
                # si la compensación del estado de Inventario también falla.
                pass
        raise

    return serialize(operation)


# ============================================================
# ELIMINAR OPERACIÓN
# ============================================================

@app.delete("/operations/{item_id}", status_code=204)
def delete(
    item_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    operation = db.get(Operation, item_id)
    if operation is None:
        raise HTTPException(404, "Operación no encontrada")

    actor = get_actor(request)
    operation_snapshot = json.dumps(
        serialize(operation),
        ensure_ascii=False,
        default=str,
    )

    try:
        register_history(
            db=db,
            operation=operation,
            action="ELIMINADA",
            field_changed="registro",
            old_value=operation_snapshot,
            new_value=None,
            actor=actor,
        )

        db.delete(operation)
        db.commit()

    except Exception:
        db.rollback()
        raise

    return None

