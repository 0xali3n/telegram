#!/usr/bin/env python3
"""Phase 1: manually post posts/draft.txt to a Telegram channel."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import tg


def main() -> None:
    try:
        token, chat_id = tg.settings()
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc

    if not tg.DRAFT.exists():
        raise SystemExit(f"Draft not found: {tg.DRAFT}")

    text = tg.DRAFT.read_text(encoding="utf-8")
    print("Bot check…")
    try:
        me = tg.get_me(token)
        print(f"  OK — @{me.get('username')} ({me.get('first_name')})")
        print(f"Posting to {chat_id}…")
        msg = tg.send_message(token, chat_id, text)
    except (ValueError, RuntimeError) as exc:
        raise SystemExit(str(exc)) from exc

    print(f"Posted. message_id={msg.get('message_id')}")
    print("Open your channel to confirm.")


if __name__ == "__main__":
    main()
