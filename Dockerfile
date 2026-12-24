FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    RUNNING_IN_DOCKER=1 \
    HOST=0.0.0.0 \
    PORT=8080 \
    DB_PATH=/app/data/bevasarlolista.db

WORKDIR /app

COPY index.html styles.css manifest.webmanifest sw.js server.py ./
COPY js ./js
COPY icons ./icons

RUN mkdir -p /app/data

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/api/health', timeout=3)" || exit 1

CMD ["python", "server.py"]
