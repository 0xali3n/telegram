#!/usr/bin/env bash
# Always-on API + Telegram poller (keeps restarting if it crashes)
set -uo pipefail
cd "$(dirname "$0")"

if [[ ! -d .venv ]]; then
  python3 -m venv .venv
  .venv/bin/pip install --upgrade pip
  .venv/bin/pip install -r requirements.txt
fi

if [[ ! -f .env ]]; then
  echo "Missing .env — copy .env.example to .env and fill secrets"
  exit 1
fi

# Free port if a dead leftover is holding it
if lsof -tiTCP:8000 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port 8000 busy — stopping old process"
  lsof -tiTCP:8000 -sTCP:LISTEN | xargs kill -9 2>/dev/null || true
  sleep 1
fi

echo "Starting always-on server on http://127.0.0.1:8000"
echo "Live:  http://127.0.0.1:8000/live"
echo "Docs:  http://127.0.0.1:8000/docs"
echo "Stop with Ctrl+C"
echo "If this window/process closes, the bot goes offline."

# No --reload: file watcher restarts kill the Telegram poller mid-flight.
# Loop so a crash comes back instead of leaving Telegram silent.
while true; do
  echo ""
  echo "[$(date '+%H:%M:%S')] uvicorn starting…"
  .venv/bin/uvicorn server:app --host 127.0.0.1 --port 8000
  code=$?
  echo "[$(date '+%H:%M:%S')] uvicorn exited ($code) — restarting in 2s"
  sleep 2
done
