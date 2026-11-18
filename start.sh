#!/usr/bin/env bash
# Start the always-on API server (http://127.0.0.1:8000)
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -d .venv ]]; then
  python3 -m venv .venv
  .venv/bin/pip install --upgrade pip
  .venv/bin/pip install -r requirements.txt
fi

if [[ ! -f .env ]]; then
  echo "Missing .env — copy .env.example to .env and fill token + channel"
  exit 1
fi

echo "Starting server on http://127.0.0.1:8000"
echo "Docs: http://127.0.0.1:8000/docs"
echo "Stop with Ctrl+C"
exec .venv/bin/uvicorn server:app --reload --host 127.0.0.1 --port 8000
