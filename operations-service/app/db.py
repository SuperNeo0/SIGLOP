import os, time
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker
DATABASE_URL=os.getenv("DATABASE_URL", "sqlite:///./dev.db")
connect_args={"check_same_thread":False} if DATABASE_URL.startswith("sqlite") else {}
engine=create_engine(DATABASE_URL, pool_pre_ping=True, connect_args=connect_args)
SessionLocal=sessionmaker(bind=engine, autoflush=False, autocommit=False)
class Base(DeclarativeBase): pass
def get_db():
    db=SessionLocal()
    try: yield db
    finally: db.close()
def init_db():
    import time
    for attempt in range(30):
        try:
            Base.metadata.create_all(bind=engine)
            # Migración incremental para instalaciones que ya tenían la tabla operations.
            columns={column["name"] for column in inspect(engine).get_columns("operations")}
            if "container_code" not in columns:
                with engine.begin() as connection:
                    connection.execute(text("ALTER TABLE operations ADD COLUMN container_code VARCHAR(30) NULL"))
                    connection.execute(text("CREATE INDEX ix_operations_container_code ON operations (container_code)"))
            return
        except Exception:
            if attempt==29: raise
            time.sleep(2)
