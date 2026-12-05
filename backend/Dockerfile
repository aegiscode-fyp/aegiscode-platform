# syntax=docker/dockerfile:1
# ---- build: install locked dependencies with uv ----
FROM python:3.15-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=0
WORKDIR /srv
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY app ./app

# ---- runtime: slim image, no build tools, non-root user ----
FROM python:3.15-slim
# WeasyPrint (PDF export) needs Pango and HarfBuzz, plus one font family for the report.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin aegis
WORKDIR /srv
COPY --from=build --chown=root:root /srv /srv
ENV PATH="/srv/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
USER 10001
EXPOSE 8010
HEALTHCHECK --interval=30s --timeout=3s CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8010/api/v1/health/ready').status==200 else 1)"
# X-Forwarded-For is trusted ONLY from the addresses in FORWARDED_ALLOW_IPS (read by uvicorn):
# set it to the Next.js container (and any TLS reverse proxy in front of it). Never use "*":
# Next.js appends to a client-supplied X-Forwarded-For, so trusting everyone would let a
# client pick its own IP and bypass the per-IP rate limits.
ENV FORWARDED_ALLOW_IPS=127.0.0.1
# The app writes its own JSON access line per request (app/core/request_context.py).
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8010", "--proxy-headers", "--no-server-header", "--no-access-log"]
