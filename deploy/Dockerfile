FROM node:22-alpine AS frontend
WORKDIR /build
COPY frontend/.npmrc frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

FROM python:3.13-slim
WORKDIR /app
ENV PYTHONPATH=/app/backend:/app/deploy \
    DATABASE_URL=sqlite:////app/demo.db \
    PYTHONDONTWRITEBYTECODE=1
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/ backend/
COPY samples/ samples/
COPY deploy/ deploy/
COPY --from=frontend /build/dist dist/
RUN alembic -c backend/alembic.ini upgrade head \
    && python deploy/seed_demo.py \
    && chmod 444 /app/demo.db \
    && useradd --create-home app
USER app
CMD ["sh", "-c", "exec uvicorn demo:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
