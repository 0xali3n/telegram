#!/usr/bin/env python3
"""
Small always-on API for posting + live incoming message viewer.

Terminal 1:  ./start.sh
Browser:     http://127.0.0.1:8000/live
"""

from __future__ import annotations

import asyncio
import html
import json
from contextlib import asynccontextmanager
import os
import secrets
from typing import Optional, Union

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import HTMLResponse, StreamingResponse
from pydantic import BaseModel, Field

import auth_ops
import bot_flow
import db
import store
import tg
from hub import hub


def _admin_token() -> str:
    tg.load_env()
    token = os.environ.get("ADMIN_API_TOKEN", "").strip()
    if not token:
        raise HTTPException(
            status_code=500,
            detail="ADMIN_API_TOKEN missing in .env",
        )
    return token


def _require_admin(
    x_admin_token: Optional[str] = None,
    authorization: Optional[str] = None,
) -> None:
    """Accept machine token OR operator session (Bearer / X-Admin-Session)."""
    expected = _admin_token()
    if x_admin_token and secrets.compare_digest(x_admin_token, expected):
        return

    session = None
    if authorization and authorization.lower().startswith("bearer "):
        session = authorization[7:].strip()
    if not session and x_admin_token and "." in x_admin_token:
        # Next may send the session cookie value as X-Admin-Token
        session = x_admin_token.strip()

    if session and auth_ops.parse_session(session):
        return

    raise HTTPException(status_code=401, detail="Unauthorized")


class OperatorLoginBody(BaseModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)

_poll_task: asyncio.Task | None = None
_bot_id: int | None = None
_bot_username: str = "Ind_ProtectionBot"
_poll_status = {
    "running": False,
    "mode": "polling",
    "last_error": None,
    "updates_seen": 0,
    "echoed": 0,
    "deleted": 0,
    "echo_enabled": True,
    "allowed_joins": 0,
    "left_unauthorized": 0,
}


def _telegram_mode() -> str:
    tg.load_env()
    mode = os.environ.get("TELEGRAM_MODE", "polling").strip().lower()
    return "webhook" if mode == "webhook" else "polling"


def _webhook_url() -> str:
    tg.load_env()
    return os.environ.get("WEBHOOK_URL", "").strip()


def _webhook_secret() -> str:
    tg.load_env()
    return os.environ.get("WEBHOOK_SECRET", "").strip()


def _should_echo(item: dict, bot_id: int, verified_ids: set[int]) -> bool:
    """Only rewrite posts in Supabase-verified paid channels."""
    if not tg.echo_enabled():
        return False
    text = (item.get("text") or "").strip()
    if not text:
        return False
    if item.get("chat_type") != "channel":
        return False
    chat_id = item.get("chat_id")
    if chat_id is None or int(chat_id) not in verified_ids:
        return False
    if tg.echo_marker() in text:
        return False
    if item.get("from_is_bot") or item.get("from_id") == bot_id:
        return False
    return True


def _build_echo_text(item: dict) -> str:
    """Keep the admin's text and append the configured tagline."""
    original = (item.get("text") or "").strip()
    return (original + tg.echo_suffix()).strip()


async def _handle_update(
    token: str,
    update: dict,
    bot_id: int,
    bot_username: str,
) -> None:
    """Shared path for polling + webhook."""
    _poll_status["updates_seen"] = _poll_status.get("updates_seen", 0) + 1
    _poll_status["echo_enabled"] = tg.echo_enabled()
    verified_ids = db.list_verified_channel_ids()
    _poll_status["verified_channels"] = len(verified_ids)

    if update.get("my_chat_member"):
        result = await bot_flow.handle_my_chat_member(token, update, bot_id)
        if result.get("action") == "allowed":
            _poll_status["allowed_joins"] = _poll_status.get("allowed_joins", 0) + 1
        elif result.get("action") == "left_unauthorized":
            _poll_status["left_unauthorized"] = (
                _poll_status.get("left_unauthorized", 0) + 1
            )
            if result.get("leave_error"):
                _poll_status["last_error"] = f"leave failed: {result['leave_error']}"
        return

    if update.get("callback_query"):
        await bot_flow.handle_callback(token, update["callback_query"], bot_username)
        return

    msg = update.get("message")
    if msg and (msg.get("chat") or {}).get("type") == "private":
        await bot_flow.handle_private_message(token, msg, bot_username)
        item = tg.normalize_update(update)
        if item and (item.get("text") or "").strip():
            saved = store.add_incoming(item)
            hub.publish(saved)
        return

    item = tg.normalize_update(update)
    if not item or not (item.get("text") or "").strip():
        return

    saved = store.add_incoming(item)
    hub.publish(saved)

    if _should_echo(item, bot_id, verified_ids):
        out = _build_echo_text(item)
        target_chat = item["chat_id"]
        await asyncio.to_thread(tg.send_message, token, target_chat, out)
        try:
            await asyncio.to_thread(
                tg.delete_message,
                token,
                item["chat_id"],
                int(item["message_id"]),
            )
            _poll_status["deleted"] = _poll_status.get("deleted", 0) + 1
        except Exception as del_exc:  # noqa: BLE001
            _poll_status["last_error"] = f"posted ok, delete failed: {del_exc}"
        _poll_status["echoed"] += 1


async def _boot_bot() -> tuple[str, int, str]:
    """Shared startup: DB check, identity, BotFather commands."""
    global _bot_id, _bot_username
    db.init_db()
    token = tg.bot_token()
    me = await asyncio.to_thread(tg.get_me, token)
    bot_id = int(me["id"])
    bot_username = me.get("username") or "Ind_ProtectionBot"
    _bot_id = bot_id
    _bot_username = bot_username
    await asyncio.to_thread(bot_flow.register_bot_commands, token)
    return token, bot_id, bot_username


async def _poll_loop() -> None:
    """Long-poll Telegram (default until HTTPS domain + webhook)."""
    offset: int | None = None
    _poll_status["running"] = True
    _poll_status["mode"] = "polling"
    _poll_status["last_error"] = None

    try:
        token, bot_id, bot_username = await _boot_bot()
        await asyncio.to_thread(tg.delete_webhook, token, False)
    except Exception as exc:  # noqa: BLE001
        _poll_status["last_error"] = str(exc)
        _poll_status["running"] = False
        return

    while True:
        try:
            token = tg.bot_token()
            updates = await asyncio.to_thread(tg.get_updates, token, offset, 25)
            for update in updates:
                offset = int(update["update_id"]) + 1
                await _handle_update(token, update, bot_id, bot_username)
            _poll_status["last_error"] = None
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            _poll_status["last_error"] = str(exc)
            await asyncio.sleep(3)


async def _webhook_boot() -> None:
    """Register HTTPS webhook with Telegram (Hostinger domain)."""
    _poll_status["mode"] = "webhook"
    _poll_status["running"] = True
    _poll_status["last_error"] = None
    try:
        token, _bot_id_local, _ = await _boot_bot()
        url = _webhook_url()
        if not url.startswith("https://"):
            raise ValueError(
                "WEBHOOK_URL must be https://… (set domain + SSL first)"
            )
        secret = _webhook_secret() or None
        await asyncio.to_thread(tg.set_webhook, token, url, secret, False)
        info = await asyncio.to_thread(tg.get_webhook_info, token)
        _poll_status["webhook_url"] = info.get("url")
        _poll_status["webhook_pending"] = info.get("pending_update_count")
    except Exception as exc:  # noqa: BLE001
        _poll_status["last_error"] = str(exc)
        _poll_status["running"] = False


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _poll_task
    db.init_db()
    mode = _telegram_mode()
    _poll_status["mode"] = mode
    if mode == "webhook":
        await _webhook_boot()
        _poll_task = None
    else:
        _poll_task = asyncio.create_task(_poll_loop())
    yield
    if _poll_task:
        _poll_task.cancel()
        try:
            await _poll_task
        except asyncio.CancelledError:
            pass
        _poll_task = None
    _poll_status["running"] = False


app = FastAPI(title="Ind Protection API", version="0.6.0", lifespan=lifespan)


class PostBody(BaseModel):
    text: str = Field(..., min_length=1, description="Message to post to the channel")
    # Prefer numeric chat_id or @username from Supabase-verified channels
    channel: Optional[Union[str, int]] = Field(
        default=None,
        description="@channel or numeric chat_id (from Supabase). If omitted, uses first verified channel.",
    )


def _resolve_post_channel(channel: Optional[Union[str, int]]) -> Union[str, int]:
    """Resolve target channel from request or Supabase verified list."""
    if channel is not None and str(channel).strip():
        return channel
    verified = db.list_verified_channel_ids()
    if not verified:
        raise ValueError(
            "No verified channels in Supabase yet. Complete bot /start → verify first, "
            "or pass channel=@username in the request body."
        )
    return next(iter(verified))


def _card_html(it: dict) -> str:
    text = html.escape((it.get("text") or "").strip() or "(no text)")
    title = html.escape(str(it.get("chat_title") or ""))
    who = html.escape(str(it.get("from_name") or ""))
    when = html.escape(str(it.get("received_at") or ""))
    kind = html.escape(str(it.get("kind") or ""))
    uid = html.escape(str(it.get("update_id") or ""))
    return (
        f'<article data-id="{uid}"><header><strong>{title}</strong> · {who} · '
        f"<span>{kind}</span><br><small>{when}</small></header>"
        f"<pre>{text}</pre></article>"
    )


@app.get("/")
def root():
    return {
        "ok": True,
        "service": "ind-protection",
        "mode": _poll_status.get("mode"),
        "endpoints": {
            "GET /health": "server + poller/webhook status",
            "GET /bot": "bot identity",
            "GET /live": "live incoming viewer",
            "POST /telegram/webhook": "Telegram updates (TELEGRAM_MODE=webhook)",
            "GET /admin/users": "list customers (X-Admin-Token)",
            "GET /admin/channels": "list channels (X-Admin-Token)",
            "DELETE /admin/channels/{chat_id}": "revoke + leave channel",
            "POST /post": "post JSON to a verified channel",
        },
    }


@app.post("/telegram/webhook")
async def telegram_webhook(
    request: Request,
    x_telegram_bot_api_secret_token: Optional[str] = Header(default=None),
):
    """Telegram pushes updates here after domain + SSL + TELEGRAM_MODE=webhook."""
    if _telegram_mode() != "webhook":
        raise HTTPException(status_code=503, detail="Webhook mode disabled")
    expected = _webhook_secret()
    if expected and not secrets.compare_digest(
        x_telegram_bot_api_secret_token or "", expected
    ):
        raise HTTPException(status_code=401, detail="Bad webhook secret")
    if _bot_id is None:
        raise HTTPException(status_code=503, detail="Bot not booted")
    try:
        update = await request.json()
        token = tg.bot_token()
        await _handle_update(token, update, int(_bot_id), _bot_username)
        _poll_status["last_error"] = None
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        _poll_status["last_error"] = str(exc)
        raise HTTPException(status_code=500, detail="Update failed") from exc
    return {"ok": True}


@app.post("/admin/auth/login")
def admin_login(body: OperatorLoginBody):
    """Username/password for Next.js admin → returns long-lived session token."""
    op = auth_ops.authenticate_operator(body.username, body.password)
    if not op:
        raise HTTPException(status_code=401, detail="Invalid username or password")
    token = auth_ops.issue_session(op)
    return {
        "ok": True,
        "token": token,
        "expires_in": auth_ops.SESSION_TTL_SEC,
        "operator": {"id": op["id"], "username": op["username"]},
    }


@app.get("/admin/auth/me")
def admin_me(
    x_admin_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    _require_admin(x_admin_token, authorization)
    session = None
    if authorization and authorization.lower().startswith("bearer "):
        session = authorization[7:].strip()
    elif x_admin_token and "." in x_admin_token:
        session = x_admin_token
    payload = auth_ops.parse_session(session or "") if session else None
    machine = False
    if x_admin_token:
        expected = _admin_token()
        machine = len(x_admin_token) == len(expected) and secrets.compare_digest(
            x_admin_token, expected
        )
    return {
        "ok": True,
        "operator": payload,
        "machine_token": machine,
    }


@app.get("/admin/users")
def admin_list_users(
    x_admin_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Customer rows from the single Supabase `users` table (for Next.js admin later)."""
    _require_admin(x_admin_token, authorization)
    res = (
        db.get_client()
        .table("users")
        .select(
            "telegram_id,username,first_name,flow_state,selected_plan,"
            "plan_status,payment_status,payment_amount,paid_at,"
            "channel_username,channel_chat_id,channel_title,channel_status,"
            "channel_verified_at,updated_at,created_at"
        )
        .order("updated_at", desc=True)
        .execute()
    )
    return {"ok": True, "count": len(res.data or []), "users": res.data or []}


@app.get("/admin/channels")
def admin_list_channels(
    x_admin_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    _require_admin(x_admin_token, authorization)
    channels = db.list_all_channels()
    enriched = []
    for ch in channels:
        sub = db.get_active_subscription(int(ch["telegram_id"]))
        enriched.append(
            {
                **ch,
                "has_active_subscription": bool(sub),
                "allowed_now": bool(
                    ch.get("chat_id")
                    and db.is_channel_allowed(int(ch["chat_id"]), ch.get("username"))
                )
                if ch.get("chat_id")
                else ch.get("status") == "pending" and bool(sub),
            }
        )
    return {"ok": True, "count": len(enriched), "channels": enriched}


@app.delete("/admin/channels/{chat_id}")
def admin_revoke_channel(
    chat_id: int,
    x_admin_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Revoke channel in Supabase and make the bot leave."""
    _require_admin(x_admin_token, authorization)
    revoked = db.revoke_channel(chat_id=chat_id)
    left = False
    leave_error = None
    try:
        tg.leave_chat(tg.bot_token(), chat_id)
        left = True
    except Exception as exc:  # noqa: BLE001
        leave_error = str(exc)
    return {
        "ok": True,
        "revoked": revoked,
        "left": left,
        "leave_error": leave_error,
    }


@app.post("/admin/channels/{chat_id}/leave")
def admin_leave_channel(
    chat_id: int,
    x_admin_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """Force bot to leave a channel (does not change DB unless already revoked)."""
    _require_admin(x_admin_token, authorization)
    try:
        tg.leave_chat(tg.bot_token(), chat_id)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"ok": True, "left": True, "chat_id": chat_id}


@app.get("/health")
def health():
    return {"ok": True, "poller": _poll_status}


@app.get("/bot")
def bot_info():
    try:
        token = tg.bot_token()
        me = tg.get_me(token)
        verified_ids = sorted(db.list_verified_channel_ids())
    except ValueError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Supabase error: {exc}") from exc

    return {
        "ok": True,
        "bot": {
            "id": me.get("id"),
            "username": me.get("username"),
            "name": me.get("first_name"),
        },
        "supabase_verified_channels": verified_ids,
        "poller": _poll_status,
    }


@app.get("/incoming")
def incoming(limit: int = 50):
    items = store.list_incoming(limit)
    return {
        "ok": True,
        "poller": _poll_status,
        "count": len(items),
        "items": items,
    }


@app.delete("/incoming")
def incoming_clear():
    store.clear_incoming()
    return {"ok": True, "cleared": True}


@app.get("/live/stream")
async def live_stream():
    """Push an event only when a new Telegram message is saved (plus rare keepalives)."""
    q = hub.subscribe()

    async def event_gen():
        try:
            hello = {"type": "hello", "poller": _poll_status}
            yield f"data: {json.dumps(hello)}\n\n"
            while True:
                try:
                    item = await asyncio.wait_for(q.get(), timeout=25)
                    payload = {"type": "message", "item": item, "poller": _poll_status}
                    yield f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
                except asyncio.TimeoutError:
                    # Keep connection alive; NOT a full page/data reload
                    ping = {"type": "ping", "poller": _poll_status}
                    yield f"data: {json.dumps(ping)}\n\n"
        finally:
            hub.unsubscribe(q)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/live", response_class=HTMLResponse)
def live():
    items = store.list_incoming(40)
    if items:
        body = "\n".join(_card_html(it) for it in items)
    else:
        body = '<p id="empty" class="empty">No messages yet. Send something in your group/channel…</p>'

    err = _poll_status.get("last_error")
    err_html = (
        f"<p id='err' class='err'>Poller error: {html.escape(str(err))}</p>"
        if err
        else "<p id='err' class='err' hidden></p>"
    )
    running = "yes" if _poll_status.get("running") else "no"

    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>Live Telegram fetch</title>
  <style>
    body {{ font-family: ui-sans-serif, system-ui, sans-serif; margin: 24px; background: #0f1419; color: #e7ecf3; }}
    h1 {{ font-size: 1.25rem; margin: 0 0 8px; }}
    .meta {{ color: #9aa4b2; margin-bottom: 16px; font-size: 0.9rem; }}
    .err {{ color: #ff8e8e; }}
    .empty {{ color: #9aa4b2; }}
    .ok {{ color: #8dde9a; }}
    article {{ background: #1a2332; border: 1px solid #2b384c; border-radius: 10px; padding: 12px 14px; margin: 10px 0; }}
    article.new {{ border-color: #3d7ea6; }}
    header {{ color: #9aa4b2; font-size: 0.85rem; margin-bottom: 8px; }}
    pre {{ white-space: pre-wrap; word-break: break-word; margin: 0; font-family: inherit; }}
    a {{ color: #7cb7ff; }}
  </style>
</head>
<body>
  <h1>Live fetch</h1>
  <p class="meta">
    Status: <strong id="status" class="ok">connecting…</strong> ·
    poller: <strong id="poller">{running}</strong> ·
    echo: <strong id="echo">{'on' if _poll_status.get('echo_enabled') else 'off'}</strong> ·
    updates: <strong id="seen">{_poll_status.get("updates_seen", 0)}</strong> ·
    echoed: <strong id="echoed">{_poll_status.get("echoed", 0)}</strong> ·
    deleted: <strong id="deleted">{_poll_status.get("deleted", 0)}</strong> ·
    <a href="/incoming">JSON</a> ·
    <a href="/docs">API docs</a>
  </p>
  {err_html}
  <p class="meta">
    Auto-echo: admin posts in channel → bot posts tagged version → <strong>deletes original</strong>.
    Bot needs channel right: <strong>Delete Messages</strong>. DMs/groups ignored.
  </p>
  <div id="feed">{body}</div>
  <script>
    function esc(s) {{
      return String(s ?? '').replace(/[&<>"']/g, c => ({{
        '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
      }})[c]);
    }}
    function card(it) {{
      const text = esc((it.text || '').trim() || '(no text)');
      return `<article class="new" data-id="${{esc(it.update_id)}}">
        <header><strong>${{esc(it.chat_title)}}</strong> · ${{esc(it.from_name)}} ·
        <span>${{esc(it.kind)}}</span><br><small>${{esc(it.received_at)}}</small></header>
        <pre>${{text}}</pre></article>`;
    }}
    function applyPoller(p) {{
      if (!p) return;
      document.getElementById('poller').textContent = p.running ? 'yes' : 'no';
      document.getElementById('echo').textContent = p.echo_enabled ? 'on' : 'off';
      document.getElementById('seen').textContent = p.updates_seen ?? 0;
      document.getElementById('echoed').textContent = p.echoed ?? 0;
      document.getElementById('deleted').textContent = p.deleted ?? 0;
      const err = document.getElementById('err');
      if (p.last_error) {{
        err.hidden = false;
        err.textContent = 'Poller error: ' + p.last_error;
      }} else {{
        err.hidden = true;
        err.textContent = '';
      }}
    }}
    const feed = document.getElementById('feed');
    const status = document.getElementById('status');
    const es = new EventSource('/live/stream');
    es.onopen = () => {{ status.textContent = 'live (push)'; status.className = 'ok'; }};
    es.onerror = () => {{ status.textContent = 'reconnecting…'; status.className = 'err'; }};
    es.onmessage = (ev) => {{
      let data;
      try {{ data = JSON.parse(ev.data); }} catch {{ return; }}
      applyPoller(data.poller);
      if (data.type !== 'message' || !data.item) return;
      const empty = document.getElementById('empty');
      if (empty) empty.remove();
      const id = String(data.item.update_id ?? '');
      if (id && feed.querySelector(`[data-id="${{CSS.escape(id)}}"]`)) return;
      feed.insertAdjacentHTML('afterbegin', card(data.item));
    }};
  </script>
</body>
</html>"""


@app.post("/post")
def post_message(body: PostBody):
    try:
        token = tg.bot_token()
        chat_id = _resolve_post_channel(body.channel)
        msg = tg.send_message(token, chat_id, body.text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return {"ok": True, "channel": chat_id, "message_id": msg.get("message_id")}


@app.post("/post-draft")
def post_draft(channel: Optional[str] = None):
    if not tg.DRAFT.exists():
        raise HTTPException(status_code=404, detail=f"Missing {tg.DRAFT}")
    text = tg.DRAFT.read_text(encoding="utf-8")
    try:
        token = tg.bot_token()
        chat_id = _resolve_post_channel(channel)
        msg = tg.send_message(token, chat_id, text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return {
        "ok": True,
        "channel": chat_id,
        "message_id": msg.get("message_id"),
        "source": "posts/draft.txt",
    }
