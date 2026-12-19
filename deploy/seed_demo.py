"""Build the portfolio dataset through the application's normal API."""
import os
import secrets
from pathlib import Path

from fastapi.testclient import TestClient

from evaluate import run
from main import app
from models import Evaluation, Session
from seed import seed

ROOT = Path(__file__).resolve().parents[1]


def main():
    admin = {"email": "demo-builder@example.test", "password": secrets.token_urlsafe(32)}
    os.environ["ADMIN_EMAIL"] = admin["email"]
    os.environ["ADMIN_PASSWORD"] = admin["password"]
    seed()
    with TestClient(app) as client:
        client.post("/api/login", json=admin).raise_for_status()
        for framework in ("Northstar", "Harbor", "Ridge"):
            filename = framework.lower() + ".txt"
            response = client.post(
                "/api/documents",
                files={"file": (filename, (ROOT / "samples" / filename).read_bytes())},
                data={"framework": framework},
            ).raise_for_status()
            if response.json()["status"] != "ready":
                raise RuntimeError(f"Unable to load {filename}.")
        client.post("/api/mappings/generate", json={"method": "cosine"}).raise_for_status()
        pair = client.get("/api/mappings", params={"classification": "overlap", "limit": 1})
        mapping = pair.raise_for_status().json()["items"][0]
        client.post(f"/api/mappings/{mapping['id']}/review", json={
            "decision": "approved",
            "classification": "overlap",
            "note": "Sample review of an equivalent requirement in the synthetic frameworks.",
        }).raise_for_status()
        client.post("/api/logout").raise_for_status()
    results = run()
    with Session.begin() as connection:
        connection.add_all(
            Evaluation(run=results["run"], method=method, metric=metric, value=value)
            for method, metrics in results["metrics"].items() for metric, value in metrics.items()
        )


if __name__ == "__main__":
    main()
