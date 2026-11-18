"""Tiny Telegram Bot API helpers (shared by script + server)."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / ".env"
DRAFT = ROOT / "posts" / "draft.txt"


def load_env(path: Path = ENV_FILE) -> None:
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def bot_token() -> str:
    """Only secret needed from .env for Telegram. Channels come from Supabase."""
    load_env()
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if not token or token.startswith("123456789"):
        raise ValueError("Missing TELEGRAM_BOT_TOKEN in .env")
    return token


def settings() -> tuple[str, str | None]:
    """Back-compat: token + optional legacy channel (prefer Supabase channels)."""
    load_env()
    token = bot_token()
    chat_id = os.environ.get("TELEGRAM_CHANNEL_ID", "").strip() or None
    if chat_id == "@your_channel_username":
        chat_id = None
    return token, chat_id


def echo_enabled() -> bool:
    load_env()
    return os.environ.get("AUTO_ECHO", "1").strip().lower() in {"1", "true", "yes", "on"}


def echo_suffix() -> str:
    load_env()
    # Default one-liner appended to every echoed post
    return os.environ.get(
        "ECHO_SUFFIX",
        "\n\n— Ind Protection (auto)",
    ).replace("\\n", "\n")


def echo_marker() -> str:
    """Used to detect our own echoed posts and avoid infinite loops."""
    load_env()
    return os.environ.get("ECHO_MARKER", "— Ind Protection (auto)").strip()


def api_call(token: str, method: str, payload: dict) -> dict:
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Telegram HTTP {exc.code}: {detail}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Network error talking to Telegram: {exc}") from exc

    if not body.get("ok"):
        raise RuntimeError(f"Telegram API error: {body}")
    return body["result"]


def get_me(token: str) -> dict:
    return api_call(token, "getMe", {})


def send_message(
    token: str,
    chat_id: str | int,
    text: str,
    reply_markup: dict | None = None,
    parse_mode: str | None = None,
) -> dict:
    text = text.strip()
    if not text:
        raise ValueError("text is empty")
    if len(text) > 4096:
        raise ValueError(f"text is {len(text)} chars; Telegram max is 4096")
    payload: dict = {
        "chat_id": chat_id,
        "text": text,
        "disable_web_page_preview": True,
    }
    if reply_markup is not None:
        payload["reply_markup"] = reply_markup
    if parse_mode:
        payload["parse_mode"] = parse_mode
    return api_call(token, "sendMessage", payload)


def answer_callback_query(token: str, callback_query_id: str, text: str | None = None) -> dict:
    payload: dict = {"callback_query_id": callback_query_id}
    if text:
        payload["text"] = text
    return api_call(token, "answerCallbackQuery", payload)


def set_my_commands(token: str, commands: list) -> dict:
    """Register slash-command menu (shows when user types /)."""
    return api_call(token, "setMyCommands", {"commands": commands})


def edit_message_text(
    token: str,
    chat_id: str | int,
    message_id: int,
    text: str,
    reply_markup: dict | None = None,
    parse_mode: str | None = None,
) -> dict:
    payload: dict = {
        "chat_id": chat_id,
        "message_id": message_id,
        "text": text.strip(),
        "disable_web_page_preview": True,
    }
    if reply_markup is not None:
        payload["reply_markup"] = reply_markup
    if parse_mode:
        payload["parse_mode"] = parse_mode
    return api_call(token, "editMessageText", payload)


def get_chat(token: str, chat_id: str | int) -> dict:
    return api_call(token, "getChat", {"chat_id": chat_id})


def get_chat_member(token: str, chat_id: str | int, user_id: int) -> dict:
    return api_call(
        token,
        "getChatMember",
        {"chat_id": chat_id, "user_id": user_id},
    )


def leave_chat(token: str, chat_id: str | int) -> dict:
    """Leave a channel/group. Used when an unpaid user adds the bot."""
    return api_call(token, "leaveChat", {"chat_id": chat_id})


def delete_message(token: str, chat_id: str | int, message_id: int) -> dict:
    """Delete a channel/group message. Bot needs can_delete_messages admin right."""
    return api_call(
        token,
        "deleteMessage",
        {
            "chat_id": chat_id,
            "message_id": message_id,
        },
    )


def delete_webhook(token: str, drop_pending: bool = False) -> dict:
    return api_call(
        token,
        "deleteWebhook",
        {"drop_pending_updates": bool(drop_pending)},
    )


def set_webhook(
    token: str,
    url: str,
    secret_token: str | None = None,
    drop_pending: bool = False,
) -> dict:
    """Point Telegram at our HTTPS endpoint (Hostinger domain)."""
    payload: dict = {
        "url": url,
        "drop_pending_updates": bool(drop_pending),
        "allowed_updates": [
            "message",
            "channel_post",
            "edited_message",
            "edited_channel_post",
            "callback_query",
            "my_chat_member",
        ],
    }
    if secret_token:
        payload["secret_token"] = secret_token
    return api_call(token, "setWebhook", payload)


def get_webhook_info(token: str) -> dict:
    return api_call(token, "getWebhookInfo", {})


def get_updates(token: str, offset: int | None = None, timeout: int = 25) -> list:
    """Long-poll Telegram for new messages / channel posts."""
    payload: dict = {
        "timeout": timeout,
        "allowed_updates": [
            "message",
            "channel_post",
            "edited_message",
            "edited_channel_post",
            "callback_query",
            "my_chat_member",
        ],
    }
    if offset is not None:
        payload["offset"] = offset

    url = f"https://api.telegram.org/bot{token}/getUpdates"
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    # Must be longer than Telegram's long-poll timeout
    try:
        with urllib.request.urlopen(req, timeout=timeout + 10) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Telegram HTTP {exc.code}: {detail}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Network error talking to Telegram: {exc}") from exc

    if not body.get("ok"):
        raise RuntimeError(f"Telegram API error: {body}")
    return body["result"]


def normalize_update(update: dict) -> dict | None:
    """Turn a raw Telegram update into a small display object."""
    msg = (
        update.get("message")
        or update.get("channel_post")
        or update.get("edited_message")
        or update.get("edited_channel_post")
    )
    if not msg:
        return None

    chat = msg.get("chat") or {}
    user = msg.get("from") or {}
    text = msg.get("text") or msg.get("caption") or ""
    kind = "channel_post" if chat.get("type") == "channel" else "message"

    return {
        "update_id": update.get("update_id"),
        "kind": kind,
        "chat_id": chat.get("id"),
        "chat_username": chat.get("username"),
        "chat_title": chat.get("title") or chat.get("username") or str(chat.get("id")),
        "chat_type": chat.get("type"),
        "from_id": user.get("id"),
        "from_is_bot": bool(user.get("is_bot")),
        "from_name": user.get("first_name") or user.get("username") or "channel/unknown",
        "from_username": user.get("username"),
        "message_id": msg.get("message_id"),
        "text": text,
        "date": msg.get("date"),
    }
