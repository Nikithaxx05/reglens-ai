"""Public portfolio entry point for the synthetic, read-only snapshot."""
import os
from pathlib import Path

from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

import main
from models import ReaderSession, User

if external_url := os.getenv("RENDER_EXTERNAL_URL"):
    os.environ.setdefault("PUBLIC_ORIGIN", external_url)

app = main.app
main.Session = ReaderSession
app.dependency_overrides[main.user_session] = lambda: User(
    id=0, email="Portfolio visitor", role="visitor", active=True,
)


@app.middleware("http")
async def restrict_demo_writes(request, call_next):
    if request.method not in {"GET", "HEAD"} and (request.method, request.url.path) != ("POST", "/api/assistant"):
        return JSONResponse({"detail": "This portfolio demo uses a read-only synthetic dataset."}, status_code=403)
    return await call_next(request)


app.mount("/", StaticFiles(directory=Path(__file__).resolve().parents[1] / "dist", html=True), name="frontend")
