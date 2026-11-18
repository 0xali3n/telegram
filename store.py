"""Simple JSON store for incoming Telegram updates."""

from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
INCOMING_FILE = DATA_DIR / "incoming.json"
MAX_ITEMS = 100

_lock = threading.Lock()


def _ensure() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not INCOMING_FILE.exists():
        INCOMING_FILE.write_text("[]", encoding="utf-8")


def _read() -> list:
    _ensure()
    try:
        return json.loads(INCOMING_FILE.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return []


def list_incoming(limit: int = 50) -> list:
    with _lock:
        items = _read()
    return items[: max(1, min(limit, MAX_ITEMS))]


def add_incoming(item: dict) -> dict:
    item = {
        **item,
        "received_at": datetime.now(timezone.utc).isoformat(),
    }
    with _lock:
        items = _read()
        items.insert(0, item)
        items = items[:MAX_ITEMS]
        INCOMING_FILE.write_text(
            json.dumps(items, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
    return item


def clear_incoming() -> None:
    with _lock:
        _ensure()
        INCOMING_FILE.write_text("[]", encoding="utf-8")
