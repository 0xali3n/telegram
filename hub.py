"""Tiny in-process pub/sub so the web page only updates on new messages."""

from __future__ import annotations

import asyncio


class Hub:
    def __init__(self) -> None:
        self._subs: set[asyncio.Queue] = set()

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=100)
        self._subs.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue) -> None:
        self._subs.discard(q)

    def publish(self, item: dict) -> None:
        dead: list[asyncio.Queue] = []
        for q in self._subs:
            try:
                q.put_nowait(item)
            except asyncio.QueueFull:
                # Slow browser tab — drop this event for that subscriber
                continue
            except Exception:
                dead.append(q)
        for q in dead:
            self._subs.discard(q)


hub = Hub()
