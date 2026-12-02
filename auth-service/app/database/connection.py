from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base
import os

from app.core.config import settings


engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    # Importar los modelos para registrarlos en SQLAlchemy
    from app.models.user import User
    from app.models.role import Role

    # Crear las tablas que todavía no existan
    Base.metadata.create_all(bind=engine)

    # Registrar los roles iniciales
    db = SessionLocal()

    try:
        default_roles = [
            {
                "name": "Administrador",
                "description": "Administración general del sistema SIGLOP."
            },
            {
                "name": "Supervisor",
                "description": "Supervisión de las operaciones portuarias."
            },
            {
                "name": "Operador",
                "description": "Ejecución de actividades operativas portuarias."
            }
        ]

        for role_data in default_roles:
            existing_role = db.query(Role).filter(
                Role.name == role_data["name"]
            ).first()

            if not existing_role:
                db.add(Role(**role_data))

        db.commit()

        # Bootstrap opcional del primer administrador. No se sobrescribe
        # una cuenta existente y no se incluyen credenciales fijas en el código.
        admin_username = os.getenv("BOOTSTRAP_ADMIN_USERNAME")
        admin_email = os.getenv("BOOTSTRAP_ADMIN_EMAIL")
        admin_password = os.getenv("BOOTSTRAP_ADMIN_PASSWORD")
        admin_name = os.getenv("BOOTSTRAP_ADMIN_FULL_NAME", "Administrador SIGLOP")

        if admin_username and admin_email and admin_password:
            from app.schemas.user import UserCreate
            from app.services.auth_service import create_user

            existing_admin = db.query(User).filter(
                (User.username == admin_username) | (User.email == admin_email)
            ).first()
            if existing_admin is None:
                admin_role = db.query(Role).filter(
                    Role.name == "Administrador"
                ).first()
                if admin_role is not None:
                    create_user(db, UserCreate(
                        username=admin_username,
                        email=admin_email,
                        password=admin_password,
                        full_name=admin_name,
                        role_id=admin_role.id,
                    ))

    finally:
        db.close()