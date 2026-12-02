from sqlalchemy.orm import Session

from app.models.user import User
from app.models.role import Role
from app.schemas.user import UserCreate
from app.core.security import (
    hash_password,
    verify_password
)


def create_user(db: Session, user_data: UserCreate):
    # Comprobar si el nombre de usuario ya existe
    existing_username = db.query(User).filter(
        User.username == user_data.username
    ).first()

    if existing_username:
        raise ValueError("El nombre de usuario ya está registrado")

    # Comprobar si el correo ya existe
    existing_email = db.query(User).filter(
        User.email == user_data.email
    ).first()

    if existing_email:
        raise ValueError("El correo electrónico ya está registrado")

    # Comprobar que el rol exista
    role = db.query(Role).filter(
        Role.id == user_data.role_id
    ).first()

    if not role:
        raise ValueError("El rol especificado no existe")

    # Crear usuario
    new_user = User(
        username=user_data.username,
        email=user_data.email,
        hashed_password=hash_password(user_data.password),
        full_name=user_data.full_name,
        role_id=user_data.role_id
    )

    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    return new_user


def authenticate_user(
    db: Session,
    username: str,
    password: str
):
    user = db.query(User).filter(
        User.username == username
    ).first()

    if not user:
        return None

    if not verify_password(password, user.hashed_password):
        return None

    if not user.is_active:
        return None

    return user