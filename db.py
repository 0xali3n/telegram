"""Supabase storage — single `users` table (plan + payment + channel on one row)."""

from __future__ import annotations

import os
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any, Optional

from supabase import Client, create_client

ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / ".env"

PLANS = {
    "1ch": {
        "code": "1ch",
        "name": "1 Channel",
        "max_channels": 1,
        "price_label": "₹499 / month",
        "price_amount": 499,
    },
    "3ch": {
        "code": "3ch",
        "name": "3 Channels",
        "max_channels": 3,
        "price_label": "₹999 / month",
        "price_amount": 999,
    },
    "5ch": {
        "code": "5ch",
        "name": "5 Channels",
        "max_channels": 5,
        "price_label": "₹1499 / month",
        "price_amount": 1499,
    },
}


def _load_env() -> None:
    if not ENV_FILE.exists():
        return
    for raw in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@lru_cache(maxsize=1)
def get_client() -> Client:
    _load_env()
    url = os.environ.get("SUPABASE_URL", "").strip()
    key = (
        os.environ.get("SUPABASE_SECRET_KEY", "").strip()
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    )
    if not url or not key:
        raise ValueError(
            "Missing SUPABASE_URL or SUPABASE_SECRET_KEY in .env\n"
            "Supabase → Project Settings → API Keys → Secret key"
        )
    if key.startswith("sb_publishable_"):
        raise ValueError(
            "You pasted the publishable key. Bot needs the SECRET key (sb_secret_...)."
        )
    return create_client(url, key)


def init_db() -> None:
    get_client().table("users").select("telegram_id").limit(1).execute()


def _channels_list(user: Optional[dict]) -> list[dict]:
    if not user:
        return []
    raw = user.get("channels")
    if isinstance(raw, list):
        return [c for c in raw if isinstance(c, dict)]
    # Fallback: flat primary channel columns
    if user.get("channel_username"):
        return [
            {
                "username": user.get("channel_username"),
                "chat_id": user.get("channel_chat_id"),
                "title": user.get("channel_title"),
                "status": user.get("channel_status") or "pending",
                "verified_at": user.get("channel_verified_at"),
                "telegram_id": user.get("telegram_id"),
            }
        ]
    return []


def _set_primary_from_list(channels: list[dict]) -> dict[str, Any]:
    """Pick verified first, else newest, for flat Table Editor columns."""
    if not channels:
        return {
            "channel_username": None,
            "channel_chat_id": None,
            "channel_title": None,
            "channel_status": None,
            "channel_verified_at": None,
        }
    ordered = sorted(
        channels,
        key=lambda c: (0 if c.get("status") == "verified" else 1, c.get("username") or ""),
    )
    top = ordered[0]
    return {
        "channel_username": top.get("username"),
        "channel_chat_id": top.get("chat_id"),
        "channel_title": top.get("title"),
        "channel_status": top.get("status"),
        "channel_verified_at": top.get("verified_at"),
    }


def _save_channels(telegram_id: int, channels: list[dict]) -> dict:
    now = _utc_now_iso()
    payload = {
        "channels": channels,
        "updated_at": now,
        **_set_primary_from_list(channels),
    }
    get_client().table("users").update(payload).eq("telegram_id", telegram_id).execute()
    return get_user(telegram_id) or {}


def upsert_user(telegram_id: int, username: Optional[str], first_name: Optional[str]) -> None:
    now = _utc_now_iso()
    existing = get_user(telegram_id)
    if existing:
        get_client().table("users").update(
            {
                "username": username,
                "first_name": first_name,
                "updated_at": now,
            }
        ).eq("telegram_id", telegram_id).execute()
        return
    get_client().table("users").insert(
        {
            "telegram_id": telegram_id,
            "username": username,
            "first_name": first_name,
            "flow_state": "idle",
            "plan_status": "none",
            "payment_status": "none",
            "channels": [],
            "created_at": now,
            "updated_at": now,
        }
    ).execute()


def set_flow(telegram_id: int, flow_state: str, selected_plan: Optional[str] = None) -> None:
    now = _utc_now_iso()
    payload: dict[str, Any] = {"flow_state": flow_state, "updated_at": now}
    if selected_plan is not None:
        payload["selected_plan"] = selected_plan
    get_client().table("users").update(payload).eq("telegram_id", telegram_id).execute()


def get_user(telegram_id: int) -> Optional[dict]:
    res = (
        get_client()
        .table("users")
        .select("*")
        .eq("telegram_id", telegram_id)
        .limit(1)
        .execute()
    )
    return res.data[0] if res.data else None


def create_subscription(telegram_id: int, plan_code: str) -> int:
    """Start / replace pending plan + payment on the same user row."""
    now = _utc_now_iso()
    plan = PLANS[plan_code]
    get_client().table("users").update(
        {
            "selected_plan": plan_code,
            "plan_status": "pending_payment",
            "payment_amount": plan["price_amount"],
            "payment_method": "manual",
            "payment_status": "pending",
            "paid_at": None,
            "updated_at": now,
        }
    ).eq("telegram_id", telegram_id).execute()
    return telegram_id  # no separate subscription id anymore


def mark_subscription_paid(telegram_id: int) -> Optional[dict]:
    user = get_user(telegram_id)
    if not user:
        return None
    if not user.get("selected_plan") and user.get("plan_status") == "none":
        return None

    now = _utc_now_iso()
    get_client().table("users").update(
        {
            "plan_status": "active",
            "payment_status": "paid",
            "paid_at": now,
            "updated_at": now,
        }
    ).eq("telegram_id", telegram_id).execute()
    return get_active_subscription(telegram_id)


def get_active_subscription(telegram_id: int) -> Optional[dict]:
    user = get_user(telegram_id)
    if not user or user.get("plan_status") != "active":
        return None
    return {
        "telegram_id": telegram_id,
        "plan_code": user.get("selected_plan"),
        "status": "active",
        "paid_at": user.get("paid_at"),
    }


def add_channel(telegram_id: int, username: str) -> dict:
    username = username.lstrip("@").lower()
    user = get_user(telegram_id) or {}
    channels = _channels_list(user)
    found = False
    for ch in channels:
        if (ch.get("username") or "").lower() == username:
            ch["status"] = "pending"
            ch["chat_id"] = None
            ch["title"] = None
            ch["verified_at"] = None
            found = True
            break
    if not found:
        channels.append(
            {
                "username": username,
                "chat_id": None,
                "title": None,
                "status": "pending",
                "verified_at": None,
            }
        )
    _save_channels(telegram_id, channels)
    return next(c for c in _channels_list(get_user(telegram_id)) if c.get("username") == username)


def list_channels(telegram_id: int) -> list[dict]:
    user = get_user(telegram_id)
    out = _channels_list(user)
    for ch in out:
        ch.setdefault("telegram_id", telegram_id)
    # newest first for UI
    return list(reversed(out))


def count_channels(telegram_id: int) -> int:
    return len(list_channels(telegram_id))


def mark_channel_verified(
    telegram_id: int,
    username: str,
    chat_id: int,
    title: Optional[str],
) -> Optional[dict]:
    username = username.lstrip("@").lower()
    now = _utc_now_iso()
    channels = _channels_list(get_user(telegram_id))
    updated = None
    for ch in channels:
        if (ch.get("username") or "").lower() == username:
            ch["status"] = "verified"
            ch["chat_id"] = chat_id
            ch["title"] = title
            ch["verified_at"] = now
            updated = ch
            break
    if not updated:
        updated = {
            "username": username,
            "chat_id": chat_id,
            "title": title,
            "status": "verified",
            "verified_at": now,
        }
        channels.append(updated)
    _save_channels(telegram_id, channels)
    updated["telegram_id"] = telegram_id
    return updated


def list_verified_channel_ids() -> set[int]:
    res = get_client().table("users").select("*").eq("plan_status", "active").execute()
    ids: set[int] = set()
    for user in res.data or []:
        for ch in _channels_list(user):
            if ch.get("status") == "verified" and ch.get("chat_id") is not None:
                ids.add(int(ch["chat_id"]))
        # also trust flat column
        if user.get("channel_status") == "verified" and user.get("channel_chat_id"):
            ids.add(int(user["channel_chat_id"]))
    return ids


def is_channel_allowed(chat_id: int, username: Optional[str] = None) -> bool:
    if chat_id in list_verified_channel_ids():
        return True

    uname = (username or "").lstrip("@").lower() or None
    res = get_client().table("users").select("*").eq("plan_status", "active").execute()
    for user in res.data or []:
        for ch in _channels_list(user):
            if ch.get("status") != "pending":
                continue
            if uname and (ch.get("username") or "").lower() == uname:
                return True
            if ch.get("chat_id") is not None and int(ch["chat_id"]) == int(chat_id):
                return True
        if (
            user.get("channel_status") == "pending"
            and uname
            and (user.get("channel_username") or "").lower() == uname
        ):
            return True
    return False


def list_all_channels() -> list[dict]:
    res = get_client().table("users").select("*").order("updated_at", desc=True).execute()
    out: list[dict] = []
    for user in res.data or []:
        tid = int(user["telegram_id"])
        chans = _channels_list(user)
        if not chans and user.get("channel_username"):
            chans = [
                {
                    "username": user.get("channel_username"),
                    "chat_id": user.get("channel_chat_id"),
                    "title": user.get("channel_title"),
                    "status": user.get("channel_status"),
                    "verified_at": user.get("channel_verified_at"),
                }
            ]
        for ch in chans:
            out.append(
                {
                    **ch,
                    "telegram_id": tid,
                    "owner_username": user.get("username"),
                    "plan_status": user.get("plan_status"),
                    "selected_plan": user.get("selected_plan"),
                }
            )
    return out


def get_channel_by_chat_id(chat_id: int) -> Optional[dict]:
    for ch in list_all_channels():
        if ch.get("chat_id") is not None and int(ch["chat_id"]) == int(chat_id):
            return ch
    return None


def get_channel_by_username(username: str) -> Optional[dict]:
    username = username.lstrip("@").lower()
    for ch in list_all_channels():
        if (ch.get("username") or "").lower() == username:
            return ch
    return None


def revoke_channel(chat_id: Optional[int] = None, username: Optional[str] = None) -> Optional[dict]:
    target = None
    if chat_id is not None:
        target = get_channel_by_chat_id(int(chat_id))
    elif username:
        target = get_channel_by_username(username)
    if not target:
        return None

    tid = int(target["telegram_id"])
    uname = (target.get("username") or "").lower()
    channels = _channels_list(get_user(tid))
    revoked = None
    for ch in channels:
        if (ch.get("username") or "").lower() == uname or (
            chat_id is not None
            and ch.get("chat_id") is not None
            and int(ch["chat_id"]) == int(chat_id)
        ):
            ch["status"] = "revoked"
            revoked = ch
    if not revoked:
        return None
    _save_channels(tid, channels)
    revoked["telegram_id"] = tid
    return revoked


def get_operator_by_username(username: str) -> Optional[dict]:
    username = username.strip().lower()
    res = (
        get_client()
        .table("operators")
        .select("*")
        .eq("username", username)
        .limit(1)
        .execute()
    )
    return res.data[0] if res.data else None


def create_operator(username: str, password_hash: str) -> dict:
    now = _utc_now_iso()
    res = (
        get_client()
        .table("operators")
        .insert(
            {
                "username": username.strip().lower(),
                "password_hash": password_hash,
                "created_at": now,
                "updated_at": now,
            }
        )
        .execute()
    )
    return res.data[0]


def _pretty_when(value: Optional[str]) -> str:
    if not value:
        return "—"
    # 2026-11-18T01:51:12... → 18 Nov 2026
    try:
        raw = str(value).replace("Z", "+00:00")
        dt = datetime.fromisoformat(raw)
        return dt.strftime("%d %b %Y")
    except Exception:
        return str(value)[:10]


def profile_summary(telegram_id: int) -> str:
    user = get_user(telegram_id)
    if not user:
        return "No profile yet. Send /start"
    channels = list_channels(telegram_id)
    plan = PLANS.get(user.get("selected_plan") or "", {})
    lines = [
        "Your profile",
        f"Name: {user.get('first_name') or '—'}",
        f"Telegram: @{user.get('username')}" if user.get("username") else "Telegram: —",
        f"Plan: {plan.get('name', user.get('selected_plan') or '—')} ({user.get('plan_status') or 'none'})",
        f"Payment: {user.get('payment_status') or 'none'}"
        + (f" · ₹{user.get('payment_amount')}" if user.get("payment_amount") else ""),
    ]
    if user.get("paid_at"):
        lines.append(f"Paid: {_pretty_when(user.get('paid_at'))}")
    lines.append("Channels:")
    if not channels:
        lines.append("• none yet")
    else:
        for ch in channels:
            uname = f"@{ch['username']}" if ch.get("username") else "—"
            bit = f"• {uname} · {ch.get('status')}"
            if ch.get("title"):
                bit += f" · {ch['title']}"
            lines.append(bit)
    return "\n".join(lines)
