#!/usr/bin/env bash
# =============================================================================
# Network Guardian — local development launcher
# Starts the FastAPI backend and the Next.js frontend together.
# For the containerised stack use: docker compose up --build
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

echo "🛡️  Network Guardian — starting local stack"
echo

# --- Backend ---------------------------------------------------------------
cd "$ROOT/backend"

if [ ! -d ".venv" ]; then
  echo "→ Creating Python virtual environment…"
  python3 -m venv .venv
fi

echo "→ Installing backend dependencies…"
./.venv/bin/pip install -q --upgrade pip
./.venv/bin/pip install -q -r requirements.txt

if [ ! -f ".env" ]; then
  echo "→ Creating backend/.env from the example (add your Gmail App Password)"
  cp .env.example .env
fi

echo "→ Starting API on http://localhost:8000 (docs at /docs)"
./.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 &
BACKEND_PID=$!

# --- Frontend --------------------------------------------------------------
cd "$ROOT/frontend"

if [ ! -d "node_modules" ]; then
  echo "→ Installing frontend dependencies…"
  npm install --no-audit --no-fund
fi

if [ ! -f ".env.local" ]; then
  cp .env.example .env.local
fi

echo "→ Starting web app on http://localhost:3000"
npm run dev &
FRONTEND_PID=$!

cleanup() {
  echo
  echo "→ Shutting down…"
  kill "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo
echo "============================================================"
echo "  Dashboard : http://localhost:3000"
echo "  API docs  : http://localhost:8000/docs"
echo "  Login     : admin@company.com / Admin@12345"
echo "============================================================"
echo "  Press Ctrl+C to stop both services."
echo

wait
