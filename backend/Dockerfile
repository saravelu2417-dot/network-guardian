FROM python:3.11-slim

# iputils-ping provides the ICMP probe; the engine falls back to a TCP
# handshake probe automatically when ICMP is filtered by the network.
RUN apt-get update \
    && apt-get install -y --no-install-recommends iputils-ping curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Allow unprivileged ICMP inside the container.
RUN echo "net.ipv4.ping_group_range = 0 2147483647" >> /etc/sysctl.conf || true

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

RUN mkdir -p /app/data/reports

ENV PORT=8000
EXPOSE 8000

# Render (and similar PaaS) assign the listen port via $PORT at runtime.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS "http://localhost:${PORT}/api/health" || exit 1

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
