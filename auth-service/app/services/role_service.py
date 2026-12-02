from sqlalchemy.orm import Session

from app.models.role import Role
from app.schemas.role import RoleCreate


def create_role(db: Session, role_data: RoleCreate):

    existing_role = db.query(Role).filter(
        Role.name == role_data.name
    ).first()

    if existing_role:
        raise ValueError("El rol ya existe")

    new_role = Role(
        name=role_data.name,
        description=role_data.description
    )

    db.add(new_role)
    db.commit()
    db.refresh(new_role)

    return new_role


def get_roles(db: Session):

    return db.query(Role).all()