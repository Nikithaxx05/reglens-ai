import os
import sys
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture
def client(tmp_path, monkeypatch):
    import main
    import models
    from seed import seed

    url = os.getenv("TEST_DATABASE_URL", f"sqlite:///{tmp_path / 'test.db'}")
    engine = models.make_engine(url)
    monkeypatch.setattr(models, "engine", engine)
    factory = models.sessionmaker(engine, expire_on_commit=False)
    app_url = os.getenv("TEST_APP_DATABASE_URL")
    app_engine = models.make_engine(app_url) if app_url else engine
    monkeypatch.setattr(main, "Session", models.sessionmaker(app_engine, expire_on_commit=False))
    reader_url = os.getenv("TEST_ASSISTANT_DATABASE_URL")
    reader_engine = models.make_engine(reader_url or url, read_only=True)
    monkeypatch.setattr(main, "ReaderSession", models.sessionmaker(reader_engine, expire_on_commit=False))
    monkeypatch.setenv("ADMIN_EMAIL", "admin@example.test")
    monkeypatch.setenv("ADMIN_PASSWORD", "test fixture password")
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    if engine.dialect.name == "postgresql":
        command.downgrade(config, "base")
    command.upgrade(config, "head")
    if reader_url:
        from grant_access import configure_roles
        configure_roles()
    import seed as seed_module
    monkeypatch.setattr(seed_module, "Session", factory)
    seed()
    with TestClient(main.app) as http:
        yield http, factory
    engine.dispose()
    reader_engine.dispose()
    if app_url:
        app_engine.dispose()
