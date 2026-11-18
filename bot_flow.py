"""Telegram private-chat onboarding — fast, few-tap UX."""

from __future__ import annotations

import re
from typing import Optional

import db
import tg

CHANNEL_RE = re.compile(r"(?:https?://)?t\.me/([A-Za-z0-9_]+)|@([A-Za-z0-9_]+)")

BOT_COMMANDS = [
    {"command": "start", "description": "Home"},
    {"command": "menu", "description": "All options"},
    {"command": "plans", "description": "Plans"},
    {"command": "profile", "description": "Account"},
    {"command": "status", "description": "Automation status"},
    {"command": "help", "description": "How it works"},
    {"command": "support", "description": "Support"},
    {"command": "cancel", "description": "Cancel setup"},
]

_CHANNEL_ADMIN_RIGHTS = "+".join(
    [
        "change_info",
        "post_messages",
        "edit_messages",
        "delete_messages",
        "restrict_members",
        "invite_users",
        "pin_messages",
        "promote_members",
        "manage_video_chats",
        "manage_chat",
        "manage_topics",
        "post_stories",
        "edit_stories",
        "delete_stories",
        "manage_direct_messages",
    ]
)


def register_bot_commands(token: str) -> None:
    tg.set_my_commands(token, BOT_COMMANDS)


def _kb(rows: list) -> dict:
    return {"inline_keyboard": rows}


def _remove_keyboard() -> dict:
    return {"remove_keyboard": True}


def _add_url(bot_username: str) -> str:
    return f"https://t.me/{bot_username}?startchannel&admin={_CHANNEL_ADMIN_RIGHTS}"


def _plans_kb() -> dict:
    return _kb(
        [
            [{"text": f"{p['name']} · {p['price_label']}", "callback_data": f"plan:{code}"}]
            for code, p in db.PLANS.items()
        ]
    )


def _payment_kb() -> dict:
    return _kb(
        [
            [{"text": "✅ I've paid", "callback_data": "paid:confirm"}],
            [{"text": "← Plans", "callback_data": "menu:plans"}],
        ]
    )


def _connect_kb(bot_username: str, *, show_verify: bool = False) -> dict:
    """One primary action: Add bot. Verify is optional fallback (auto-runs on add)."""
    rows = [[{"text": "➕ Add me to channel", "url": _add_url(bot_username)}]]
    if show_verify:
        rows.append([{"text": "Retry verify", "callback_data": "verify:channel"}])
    return _kb(rows)


def _done_kb() -> dict:
    return _kb(
        [
            [
                {"text": "Status", "callback_data": "menu:status"},
                {"text": "Profile", "callback_data": "menu:profile"},
            ]
        ]
    )


def _menu_kb() -> dict:
    return _kb(
        [
            [
                {"text": "Home", "callback_data": "menu:home"},
                {"text": "Plans", "callback_data": "menu:plans"},
            ],
            [
                {"text": "Profile", "callback_data": "menu:profile"},
                {"text": "Status", "callback_data": "menu:status"},
            ],
            [
                {"text": "Help", "callback_data": "menu:help"},
                {"text": "Support", "callback_data": "menu:support"},
            ],
        ]
    )


def _friendly_tg_error(exc: Exception) -> str:
    raw = str(exc)
    low = raw.lower()
    if "member list is inaccessible" in low:
        return "Not an admin there yet. Tap Add me → leave all toggles ON."
    if "chat not found" in low:
        return "Channel not found. Check @username and try again."
    if "bot is not a member" in low or "not enough rights" in low:
        return "I'm not in that channel, or rights are missing."
    if "error_code" in low or "Telegram HTTP" in raw or raw.strip().startswith("{"):
        return "Couldn't check rights. Add me again with all toggles ON."
    return "Something went wrong. Tap Add me again."


def parse_channel_username(text: str) -> Optional[str]:
    m = CHANNEL_RE.search((text or "").strip())
    if not m:
        return None
    return (m.group(1) or m.group(2) or "").lower() or None


def _state(telegram_id: int) -> dict:
    sub = db.get_active_subscription(telegram_id)
    channels = db.list_channels(telegram_id)
    user = db.get_user(telegram_id) or {}
    return {
        "sub": sub,
        "channels": channels,
        "verified": [c for c in channels if c.get("status") == "verified"],
        "pending": [c for c in channels if c.get("status") == "pending"],
        "flow": user.get("flow_state") or "idle",
        "selected_plan": user.get("selected_plan"),
        "user": user,
    }


def _send(
    token: str,
    chat_id: int,
    text: str,
    kb: Optional[dict] = None,
    *,
    html: bool = True,
) -> None:
    tg.send_message(
        token,
        chat_id,
        text,
        reply_markup=kb,
        parse_mode="HTML" if html else None,
    )


def show_home(
    token: str,
    telegram_id: int,
    bot_username: str,
    *,
    clear_reply_keyboard: bool = False,
) -> None:
    st = _state(telegram_id)

    def _out(text: str, kb: Optional[dict] = None) -> None:
        # Inline + ReplyKeyboardRemove can't share one message — clear bar first if needed.
        if clear_reply_keyboard:
            tg.send_message(
                token,
                telegram_id,
                text,
                reply_markup=_remove_keyboard(),
                parse_mode="HTML",
            )
            if kb is not None:
                tg.send_message(token, telegram_id, "↓", reply_markup=kb)
            return
        _send(token, telegram_id, text, kb)

    # Active → one compact home
    if st["verified"] and st["sub"]:
        names = ", ".join(f"@{c['username']}" for c in st["verified"][:3])
        _out(
            f"<b>Ind Protection</b> 🟢\n"
            f"Live on {names}\n"
            "Post a short draft in the channel — I handle the rest.",
            _done_kb(),
        )
        return

    # Paid, waiting to connect
    if st["sub"] and st["pending"]:
        uname = st["pending"][0]["username"]
        _out(
            f"<b>Connect @{uname}</b>\n"
            "Tap below → leave <b>all</b> admin toggles ON.\n"
            "I’ll finish automatically.",
            _connect_kb(bot_username),
        )
        return

    if st["sub"] and not st["channels"]:
        _out("<b>Send your channel</b>\n<code>@mychannel</code> or t.me link")
        return

    if st["flow"] == "await_payment":
        plan = db.PLANS.get(st["selected_plan"] or "", {})
        _out(
            f"<b>{plan.get('name', 'Plan')}</b> · {plan.get('price_label', '')}\n"
            "Pay, then tap I’ve paid.",
            _payment_kb(),
        )
        return

    if st["flow"] == "await_channel":
        plan = db.PLANS.get(st["selected_plan"] or "", {})
        _out(
            f"<b>{plan.get('name', 'Plan')}</b>\n"
            "Send channel: <code>@mychannel</code>",
            _kb([[{"text": "← Plans", "callback_data": "menu:plans"}]]),
        )
        return

    # New user — plans on first screen (saves a click)
    _out(
        "<b>Ind Protection</b>\n"
        "Draft in channel → clean post + tagline → draft removed.\n\n"
        "Pick a plan:",
        _plans_kb(),
    )


def show_menu(token: str, telegram_id: int) -> None:
    _send(token, telegram_id, "Menu", _menu_kb(), html=False)


def show_plans(token: str, telegram_id: int) -> None:
    _send(token, telegram_id, "<b>Plans</b>", _plans_kb())


def show_profile(token: str, telegram_id: int) -> None:
    _send(token, telegram_id, db.profile_summary(telegram_id), _done_kb(), html=False)


def show_status(token: str, telegram_id: int) -> None:
    st = _state(telegram_id)
    if st["verified"] and st["sub"]:
        auto = "🟢 ON"
    elif st["sub"] and st["pending"]:
        auto = "🟡 Add me to channel"
    elif st["sub"]:
        auto = "🟡 Need channel"
    else:
        auto = "🔴 OFF"
    plan = (
        db.PLANS.get((st["sub"] or {}).get("plan_code", ""), {}).get("name", "—")
        if st["sub"]
        else "—"
    )
    lines = [f"<b>Status</b> {auto}", f"Plan: {plan}"]
    for ch in st["verified"]:
        lines.append(f"• @{ch['username']} live")
    for ch in st["pending"]:
        lines.append(f"• @{ch['username']} pending")
    if st["pending"] and st["sub"]:
        me = tg.get_me(token)
        _send(
            token,
            telegram_id,
            "\n".join(lines),
            _connect_kb(me.get("username") or "Ind_ProtectionBot"),
        )
    else:
        _send(token, telegram_id, "\n".join(lines), _done_kb())


def show_help(token: str, telegram_id: int) -> None:
    _send(
        token,
        telegram_id,
        "<b>How it works</b>\n"
        "1. Pick plan → send @channel\n"
        "2. Confirm payment\n"
        "3. Add me (all rights ON) — auto-connects\n"
        "4. Post a draft in the channel\n\n"
        "/menu · /cancel",
        _plans_kb(),
    )


def show_support(token: str, telegram_id: int) -> None:
    _send(
        token,
        telegram_id,
        "<b>Support</b>\n"
        "Add me again with all toggles green.\n"
        "Include your @username + channel when messaging the operator.",
        _done_kb(),
    )


async def handle_private_message(token: str, message: dict, bot_username: str) -> None:
    chat = message.get("chat") or {}
    if chat.get("type") != "private":
        return

    user = message.get("from") or {}
    telegram_id = int(user["id"])
    text = (message.get("text") or "").strip()
    db.upsert_user(telegram_id, user.get("username"), user.get("first_name"))
    row = db.get_user(telegram_id)

    cmd = text.split()[0].lower().split("@")[0] if text.startswith("/") else text

    legacy = {
        "🏠 Home": "/home",
        "📦 Plans": "/plans",
        "👤 Profile": "/profile",
        "📊 Status": "/status",
        "❓ Help": "/help",
        "💬 Support": "/support",
        "❌ Cancel": "/cancel",
    }
    if text in legacy:
        cmd = legacy[text]

    if cmd in {"/start", "/home"}:
        show_home(
            token,
            telegram_id,
            bot_username,
            clear_reply_keyboard=(cmd == "/start"),
        )
        return
    if cmd == "/menu":
        show_menu(token, telegram_id)
        return
    if cmd == "/plans":
        show_plans(token, telegram_id)
        return
    if cmd == "/profile":
        show_profile(token, telegram_id)
        return
    if cmd == "/status":
        show_status(token, telegram_id)
        return
    if cmd == "/help":
        show_help(token, telegram_id)
        return
    if cmd == "/support":
        show_support(token, telegram_id)
        return
    if cmd == "/cancel":
        db.set_flow(telegram_id, "idle")
        _send(token, telegram_id, "Cancelled.", html=False)
        show_home(token, telegram_id, bot_username)
        return
    if cmd == "/setup":
        show_home(token, telegram_id, bot_username)
        return

    if row and row.get("flow_state") == "await_channel":
        username = parse_channel_username(text)
        if not username:
            _send(
                token,
                telegram_id,
                "Send <code>@channel</code> or a t.me link.\n/cancel to stop.",
            )
            return

        plan_code = row.get("selected_plan")
        plan = db.PLANS.get(plan_code or "")
        if not plan:
            show_plans(token, telegram_id)
            return

        verified_count = sum(
            1 for c in db.list_channels(telegram_id) if c["status"] == "verified"
        )
        if verified_count >= plan["max_channels"]:
            _send(
                token,
                telegram_id,
                f"Plan allows {plan['max_channels']} channel(s). Upgrade:",
                _plans_kb(),
            )
            return

        db.add_channel(telegram_id, username)
        db.create_subscription(telegram_id, plan_code)
        db.set_flow(telegram_id, "await_payment")
        _send(
            token,
            telegram_id,
            f"<b>@{username}</b> · {plan['name']} · {plan['price_label']}\n"
            "Pay, then tap I’ve paid.",
            _payment_kb(),
        )
        return

    st = _state(telegram_id)
    if st["sub"] and st["pending"]:
        _send(
            token,
            telegram_id,
            f"Connect @{st['pending'][0]['username']} — one tap:",
            _connect_kb(bot_username),
        )
        return
    if st["flow"] == "await_payment":
        _send(token, telegram_id, "Tap I’ve paid when ready.", _payment_kb())
        return

    _send(token, telegram_id, "Send /start", html=False)


async def handle_callback(token: str, callback: dict, bot_username: str) -> None:
    data = (callback.get("data") or "").strip()
    cq_id = callback.get("id")
    user = callback.get("from") or {}
    telegram_id = int(user["id"])

    db.upsert_user(telegram_id, user.get("username"), user.get("first_name"))

    if data == "menu:open":
        tg.answer_callback_query(token, cq_id)
        show_menu(token, telegram_id)
        return

    if data in {"menu:home", "menu:cancel"}:
        if data == "menu:cancel":
            db.set_flow(telegram_id, "idle")
        tg.answer_callback_query(token, cq_id)
        show_home(token, telegram_id, bot_username)
        return

    if data == "menu:plans":
        tg.answer_callback_query(token, cq_id)
        show_plans(token, telegram_id)
        return
    if data == "menu:profile":
        tg.answer_callback_query(token, cq_id)
        show_profile(token, telegram_id)
        return
    if data == "menu:status":
        tg.answer_callback_query(token, cq_id)
        show_status(token, telegram_id)
        return
    if data == "menu:help":
        tg.answer_callback_query(token, cq_id)
        show_help(token, telegram_id)
        return
    if data == "menu:support":
        tg.answer_callback_query(token, cq_id)
        show_support(token, telegram_id)
        return
    if data == "menu:setup":
        tg.answer_callback_query(token, cq_id)
        show_home(token, telegram_id, bot_username)
        return

    if data.startswith("plan:"):
        plan_code = data.split(":", 1)[1]
        plan = db.PLANS.get(plan_code)
        tg.answer_callback_query(token, cq_id, text=plan["name"] if plan else None)
        if not plan:
            show_plans(token, telegram_id)
            return
        db.set_flow(telegram_id, "await_channel", selected_plan=plan_code)
        _send(
            token,
            telegram_id,
            f"<b>{plan['name']}</b> · {plan['price_label']}\n"
            "Send your channel:\n<code>@mychannel</code>",
            _kb([[{"text": "← Plans", "callback_data": "menu:plans"}]]),
        )
        return

    if data == "paid:confirm":
        sub = db.mark_subscription_paid(telegram_id)
        db.set_flow(telegram_id, "await_verify")
        if not sub:
            tg.answer_callback_query(token, cq_id, text="Pick a plan first")
            show_plans(token, telegram_id)
            return
        tg.answer_callback_query(token, cq_id, text="Payment noted")
        plan = db.PLANS.get(sub["plan_code"], {})
        _send(
            token,
            telegram_id,
            f"Paid · <b>{plan.get('name', sub['plan_code'])}</b>\n"
            "Last step — add me (all toggles ON). I’ll connect automatically.",
            _connect_kb(bot_username),
        )
        return

    if data == "verify:channel":
        tg.answer_callback_query(token, cq_id, text="Checking…")
        await _verify_latest_channel(token, telegram_id, bot_username)
        return

    tg.answer_callback_query(token, cq_id)


def _rights_ok(member: dict) -> tuple[bool, bool, str]:
    status = member.get("status")
    can_post = bool(member.get("can_post_messages")) or status == "creator"
    can_delete = bool(member.get("can_delete_messages")) or status == "creator"
    return can_post, can_delete, status or ""


async def _verify_latest_channel(
    token: str,
    telegram_id: int,
    bot_username: str,
    *,
    prefer_username: Optional[str] = None,
    prefer_chat_id: Optional[int] = None,
    prefer_title: Optional[str] = None,
) -> bool:
    channels = db.list_channels(telegram_id)
    pending = next((c for c in channels if c["status"] == "pending"), None)
    target = pending or next(
        (c for c in channels if c["status"] != "verified"), None
    ) or (channels[0] if channels else None)

    if prefer_username:
        match = next(
            (
                c
                for c in channels
                if (c.get("username") or "").lower() == prefer_username.lower()
            ),
            None,
        )
        target = match or target

    if not target and prefer_username:
        # Paid user added bot before saving? still allow if they have pending flat row
        target = {"username": prefer_username.lstrip("@").lower()}

    if not target:
        _send(
            token,
            telegram_id,
            "No channel on file. Pick a plan first.",
            _plans_kb(),
        )
        return False

    username = (target.get("username") or prefer_username or "").lstrip("@").lower()
    chat = None
    chat_id = prefer_chat_id or target.get("chat_id")
    title = prefer_title or target.get("title")

    try:
        if chat_id:
            chat = tg.get_chat(token, int(chat_id))
        else:
            chat = tg.get_chat(token, f"@{username}")
            chat_id = chat.get("id")
        title = chat.get("title") or title
        username = (chat.get("username") or username or "").lower()
    except Exception as exc:  # noqa: BLE001
        _send(
            token,
            telegram_id,
            _friendly_tg_error(exc),
            _connect_kb(bot_username, show_verify=True),
        )
        return False

    me = tg.get_me(token)
    try:
        member = tg.get_chat_member(token, int(chat_id), int(me["id"]))
    except Exception as exc:  # noqa: BLE001
        _send(
            token,
            telegram_id,
            _friendly_tg_error(exc),
            _connect_kb(bot_username, show_verify=True),
        )
        return False

    can_post, can_delete, status = _rights_ok(member)
    if status not in {"administrator", "creator"}:
        _send(
            token,
            telegram_id,
            f"Need admin on @{username}. Tap Add me — all toggles ON.",
            _connect_kb(bot_username, show_verify=True),
        )
        return False
    if not can_post or not can_delete:
        _send(
            token,
            telegram_id,
            f"Need Post + Delete on @{username}. Fix rights, then Retry verify.",
            _connect_kb(bot_username, show_verify=True),
        )
        return False

    # Ensure channel row exists
    if not any((c.get("username") or "").lower() == username for c in channels):
        db.add_channel(telegram_id, username)

    db.mark_channel_verified(telegram_id, username, int(chat_id), title)
    db.set_flow(telegram_id, "idle")
    _send(
        token,
        telegram_id,
        f"✅ <b>@{username}</b> connected\n"
        "Automation ON — post a short draft in the channel.",
        _done_kb(),
    )
    return True


async def handle_my_chat_member(token: str, update: dict, bot_id: int) -> dict:
    mcm = update.get("my_chat_member") or {}
    chat = mcm.get("chat") or {}
    if chat.get("type") != "channel":
        return {"action": "ignored", "reason": "not_channel"}

    new_member = mcm.get("new_chat_member") or {}
    new_user = new_member.get("user") or {}
    if int(new_user.get("id") or 0) != int(bot_id):
        return {"action": "ignored", "reason": "not_about_bot"}

    status = new_member.get("status")
    if status in {"left", "kicked"}:
        return {"action": "ignored", "reason": status}
    if status not in {"administrator", "member", "restricted"}:
        return {"action": "ignored", "reason": f"status:{status}"}

    chat_id = int(chat["id"])
    username = chat.get("username")
    title = chat.get("title") or username or str(chat_id)
    bot_username = (tg.get_me(token).get("username") or "Ind_ProtectionBot")

    if db.is_channel_allowed(chat_id, username):
        adder = mcm.get("from") or {}
        adder_id = adder.get("id")
        # Instant finish — no Verify tap needed
        if adder_id and status == "administrator":
            can_post = bool(new_member.get("can_post_messages"))
            can_delete = bool(new_member.get("can_delete_messages"))
            if can_post and can_delete and username:
                await _verify_latest_channel(
                    token,
                    int(adder_id),
                    bot_username,
                    prefer_username=username,
                    prefer_chat_id=chat_id,
                    prefer_title=title,
                )
            elif can_post and can_delete and not username:
                # Private channel without username — verify by chat_id if pending exists
                await _verify_latest_channel(
                    token,
                    int(adder_id),
                    bot_username,
                    prefer_chat_id=chat_id,
                    prefer_title=title,
                )
            else:
                try:
                    _send(
                        token,
                        int(adder_id),
                        f"Added to {('@' + username) if username else title}, "
                        "but Post/Delete is off. Turn them ON, then Retry verify.",
                        _connect_kb(bot_username, show_verify=True),
                        html=False,
                    )
                except Exception:
                    pass
        return {
            "action": "allowed",
            "chat_id": chat_id,
            "username": username,
            "title": title,
        }

    try:
        tg.leave_chat(token, chat_id)
        left = True
        leave_error = None
    except Exception as exc:  # noqa: BLE001
        left = False
        leave_error = str(exc)

    adder = mcm.get("from") or {}
    adder_id = adder.get("id")
    if adder_id:
        try:
            uname = f"@{username}" if username else title
            _send(
                token,
                int(adder_id),
                f"Left {uname} — no active plan.\n/start to subscribe.",
                html=False,
            )
        except Exception:
            pass

    return {
        "action": "left_unauthorized",
        "chat_id": chat_id,
        "username": username,
        "title": title,
        "left": left,
        "leave_error": leave_error,
    }
