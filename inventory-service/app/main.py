from datetime import datetime

from fastapi import FastAPI, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import (
    String,
    Integer,
    DateTime,
    Float,
    select,
    or_
)
from sqlalchemy.orm import Mapped, mapped_column, Session

from .db import Base, get_db, init_db


# =========================================================
# CONFIGURACIÓN DE LA APLICACIÓN
# =========================================================

app = FastAPI(
    title="SIGLOP · Activos e Inventario",
    version="1.0.0",
    description="Administración de contenedores, mercancías y activos de terminal."
)

# =========================================================
# MODELO DE BASE DE DATOS
# =========================================================

class Container(Base):

    __tablename__ = "containers"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True
    )

    code: Mapped[str] = mapped_column(
        String(30),
        unique=True,
        index=True
    )

    cargo: Mapped[str] = mapped_column(
        String(140)
    )

    type: Mapped[str] = mapped_column(
        String(40),
        default="20 pies"
    )

    status: Mapped[str] = mapped_column(
        String(40),
        default="En patio"
    )

    location: Mapped[str] = mapped_column(
        String(100),
        default="Patio A"
    )

    weight_tons: Mapped[float] = mapped_column(
        Float,
        default=0
    )

    client: Mapped[str] = mapped_column(
        String(120),
        default="Sin asignar"
    )

    customs_status: Mapped[str] = mapped_column(
        String(40),
        default="Pendiente"
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow
    )


# =========================================================
# ESQUEMAS DE VALIDACIÓN
# =========================================================

class ContainerIn(BaseModel):

    code: str = Field(min_length=4, max_length=30)
    cargo: str = Field(min_length=1, max_length=140)
    type: str = Field(default="20 pies", max_length=40)
    status: str = Field(default="En patio", max_length=40)
    location: str = Field(default="Patio A", max_length=100)
    weight_tons: float = Field(default=0, ge=0)
    client: str = Field(default="Sin asignar", max_length=120)
    customs_status: str = Field(default="Pendiente", max_length=40)


class ContainerPatch(BaseModel):

    cargo: str | None = Field(default=None, max_length=140)
    type: str | None = Field(default=None, max_length=40)
    status: str | None = Field(default=None, max_length=40)
    location: str | None = Field(default=None, max_length=100)
    weight_tons: float | None = Field(default=None, ge=0)
    client: str | None = Field(default=None, max_length=120)
    customs_status: str | None = Field(default=None, max_length=40)


# =========================================================
# SERIALIZACIÓN
# =========================================================

def serialize(container: Container):

    return {
        "id": container.id,
        "code": container.code,
        "cargo": container.cargo,
        "type": container.type,
        "status": container.status,
        "location": container.location,
        "weight_tons": container.weight_tons,
        "client": container.client,
        "customs_status": container.customs_status,
        "created_at": container.created_at.isoformat()
    }


# =========================================================
# INICIALIZACIÓN DE LA BASE DE DATOS
# =========================================================

@app.on_event("startup")
def startup():

    init_db()

    db = next(get_db())

    try:

        if db.query(Container).count() == 0:

            initial_containers = [

                Container(
                    code="MSCU-482190-3",
                    cargo="Componentes electrónicos",
                    type="40 pies HC",
                    status="En patio",
                    location="Patio A-04",
                    weight_tons=18.4,
                    client="Comercial del Golfo"
                ),

                Container(
                    code="CMAU-210845-7",
                    cargo="Granos a granel",
                    type="20 pies",
                    status="En inspección",
                    location="Zona de revisión",
                    weight_tons=22.1,
                    client="Agroexportadora Maya"
                ),

                Container(
                    code="TGHU-903117-2",
                    cargo="Equipo industrial",
                    type="40 pies",
                    status="Programado para salida",
                    location="Muelle 2",
                    weight_tons=16.8,
                    client="Industrias del Sureste"
                )

            ]

            db.add_all(initial_containers)
            db.commit()

    finally:
        db.close()


# =========================================================
# HEALTH CHECK
# =========================================================

@app.get("/health")
def health():

    return {
        "service": "inventory-service",
        "status": "ok"
    }


# =========================================================
# RESUMEN DEL INVENTARIO
# =========================================================

@app.get("/inventory/summary")
def summary(db: Session = Depends(get_db)):

    containers = db.scalars(
        select(Container)
    ).all()

    return {

        "total": len(containers),

        "yard": sum(
            container.status == "En patio"
            for container in containers
        ),

        "inspection": sum(
            container.status == "En inspección"
            for container in containers
        ),

        "departures": sum(
            container.status == "Programado para salida"
            for container in containers
        )

    }


# =========================================================
# CONSULTAR CONTENEDORES
# =========================================================

@app.get("/inventory/containers")
def list_containers(
    search: str | None = None,
    status_filter: str | None = None,
    db: Session = Depends(get_db)
):

    query = select(Container).order_by(
        Container.id.desc()
    )

    if search:

        query = query.where(
            or_(
                Container.code.contains(search),
                Container.cargo.contains(search),
                Container.client.contains(search)
            )
        )

    if status_filter:

        query = query.where(
            Container.status == status_filter
        )

    containers = db.scalars(query).all()

    return [
        serialize(container)
        for container in containers
    ]


# =========================================================
# REGISTRAR CONTENEDOR
# =========================================================

@app.post(
    "/inventory/containers",
    status_code=status.HTTP_201_CREATED
)
def create_container(
    data: ContainerIn,
    db: Session = Depends(get_db)
):

    existing = db.scalar(
        select(Container).where(
            Container.code == data.code
        )
    )

    if existing:

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="El código de contenedor ya existe"
        )

    container = Container(
        **data.model_dump()
    )

    try:

        db.add(container)
        db.commit()
        db.refresh(container)

        return serialize(container)

    except Exception:

        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Error al registrar el contenedor"
        )


# =========================================================
# ACTUALIZAR CONTENEDOR
# =========================================================

@app.patch("/inventory/containers/{item_id}")
def update_container(
    item_id: int,
    data: ContainerPatch,
    db: Session = Depends(get_db)
):

    container = db.get(
        Container,
        item_id
    )

    if not container:

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contenedor no encontrado"
        )

    changes = data.model_dump(
        exclude_unset=True
    )

    for field, value in changes.items():

        setattr(
            container,
            field,
            value
        )

    try:

        db.commit()
        db.refresh(container)

        return serialize(container)

    except Exception:

        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Error al actualizar el contenedor"
        )


# =========================================================
# ELIMINAR CONTENEDOR
# =========================================================

@app.delete(
    "/inventory/containers/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT
)
def delete_container(
    item_id: int,
    db: Session = Depends(get_db)
):

    container = db.get(
        Container,
        item_id
    )

    if not container:

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contenedor no encontrado"
        )

    try:

        db.delete(container)
        db.commit()

        return None

    except Exception:

        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Error al eliminar el contenedor"
        )