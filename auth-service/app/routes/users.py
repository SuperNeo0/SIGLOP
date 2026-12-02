from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from jose import JWTError, jwt

from app.database.connection import get_db
from app.core.config import settings
from app.models.user import User
from app.models.role import Role
from app.schemas.user import (
    UserCreate,
    UserResponse,
    UserAdminUpdate
)
from app.services.auth_service import create_user


router = APIRouter(
    prefix="/users",
    tags=["Users"]
)

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl="/auth/login"
)


# Verificar que el usuario autenticado sea administrador
def require_admin(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="No se pudo validar el token",
        headers={"WWW-Authenticate": "Bearer"}
    )

    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )

        username = payload.get("sub")

        if username is None:
            raise credentials_exception

    except JWTError:
        raise credentials_exception

    current_user = db.query(User).filter(
        User.username == username
    ).first()

    if current_user is None or not current_user.is_active:
        raise credentials_exception

    if current_user.role.name != "Administrador":
        raise HTTPException(
            status_code=403,
            detail="No tienes permisos para administrar usuarios"
        )

    return current_user


# Consultar usuarios
@router.get("/", response_model=list[UserResponse])
def list_users(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    return db.query(User).order_by(User.id).all()


# Registrar usuario desde el panel administrativo
@router.post(
    "/",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED
)
def register_user(
    user_data: UserCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    try:
        return create_user(db, user_data)

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


# Actualizar usuario
@router.patch("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    data: UserAdminUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="Usuario no encontrado"
        )

    changes = data.model_dump(exclude_unset=True)

    if not changes:
        raise HTTPException(
            status_code=400,
            detail="No se proporcionaron cambios"
        )

    if user_id == admin.id and (
        "role_id" in changes or changes.get("is_active") is False
    ):
        raise HTTPException(
            status_code=400,
            detail="No puedes modificar tu propio rol o desactivar tu cuenta"
        )

    # Validar correo electrónico
    if "email" in changes:
        existing_email = db.query(User).filter(
            User.email == changes["email"],
            User.id != user_id
        ).first()

        if existing_email:
            raise HTTPException(
                status_code=409,
                detail="El correo electrónico ya está registrado"
            )

    # Validar rol
    new_role = None

    if "role_id" in changes:
        new_role = db.query(Role).filter(
            Role.id == changes["role_id"]
        ).first()

        if not new_role:
            raise HTTPException(
                status_code=404,
                detail="El rol especificado no existe"
            )

    # Evitar dejar el sistema sin administradores activos
    is_removing_admin = (
        user.role.name == "Administrador"
        and (
            changes.get("is_active") is False
            or (
                new_role is not None
                and new_role.name != "Administrador"
            )
        )
        and user.is_active
    )

    if is_removing_admin:
        active_admins = (
            db.query(User)
            .join(Role)
            .filter(
                Role.name == "Administrador",
                User.is_active == True
            )
            .count()
        )

        if active_admins <= 1:
            raise HTTPException(
                status_code=409,
                detail="No se puede desactivar o cambiar el rol del último administrador activo"
            )

    for key, value in changes.items():
        if value is None:
            raise HTTPException(
                status_code=400,
                detail=f"El campo {key} no puede estar vacío"
            )

        setattr(user, key, value)

    try:
        db.commit()
        db.refresh(user)

    except Exception:
        db.rollback()
        raise

    return user