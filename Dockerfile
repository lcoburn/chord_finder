FROM node:22-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim-bookworm
COPY --from=ghcr.io/astral-sh/uv:0.6.14 /uv /usr/local/bin/uv
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 app \
    && install -d -o app -g app /data
WORKDIR /app
ENV UV_PYTHON_DOWNLOADS=never \
    UKE_DATA_DIR=/data \
    OPENBLAS_NUM_THREADS=1 \
    OMP_NUM_THREADS=1 \
    NUMBA_CACHE_DIR=/data/numba-cache
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev
COPY backend/app/ backend/app/
COPY --from=frontend /build/dist frontend/dist/
COPY --chown=app:app data/songs/ /data/songs/
USER app
EXPOSE 8000
CMD ["/app/.venv/bin/uvicorn", "--app-dir", "backend", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
