import os, time
from sqlalchemy import create_engine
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
            # Migra volúmenes anteriores sin eliminar los datos existentes.
            from sqlalchemy import inspect, text
            inspector=inspect(engine)
            if "containers" in inspector.get_table_names():
                columns={c["name"] for c in inspector.get_columns("containers")}
                if "customs_status" not in columns:
                    with engine.begin() as conn:
                        conn.execute(text("ALTER TABLE containers ADD COLUMN customs_status VARCHAR(40) NOT NULL DEFAULT 'Pendiente'"))
            return
        except Exception:
            if attempt==29: raise
            time.sleep(2)
