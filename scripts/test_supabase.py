#!/usr/bin/env python3
"""Quick Supabase read/write check using .env credentials."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import db


def main() -> None:
    print("1) init_db / connect…")
    db.get_client.cache_clear()
    db.init_db()
    print("   OK — connected + users table readable")

    test_id = 9000000001
    print("2) upsert_user (push)…")
    db.upsert_user(test_id, "test_supabase_bot", "Supabase Test")
    user = db.get_user(test_id)
    assert user, "user missing after insert"
    print("   OK — fetch user:", user.get("telegram_id"), user.get("username"), user.get("flow_state"))

    print("3) set_flow + fetch…")
    db.set_flow(test_id, "await_channel", selected_plan="1ch")
    user = db.get_user(test_id)
    assert user and user["flow_state"] == "await_channel", user
    assert user["selected_plan"] == "1ch", user
    print("   OK — flow:", user["flow_state"], "plan:", user["selected_plan"])

    print("4) create_subscription + payment…")
    sub_id = db.create_subscription(test_id, "1ch")
    print("   OK — subscription id:", sub_id)

    print("5) mark paid + active sub…")
    sub = db.mark_subscription_paid(test_id)
    assert sub and sub["status"] == "active", sub
    active = db.get_active_subscription(test_id)
    assert active and active["status"] == "active"
    print("   OK — active plan:", active["plan_code"], "paid_at:", active.get("paid_at"))

    print("6) add_channel + verify…")
    ch = db.add_channel(test_id, "ind_protection")
    print("   OK — channel pending:", ch.get("username"), ch.get("status"))
    verified = db.mark_channel_verified(
        test_id, "ind_protection", -1004314163896, "Ind Protection"
    )
    assert verified and verified["status"] == "verified", verified
    ids = db.list_verified_channel_ids()
    assert -1004314163896 in ids, ids
    print("   OK — verified chat_ids:", ids)

    print("7) profile_summary…")
    print(db.profile_summary(test_id))
    print("\nALL_SUPABASE_CHECKS_PASSED")


if __name__ == "__main__":
    main()
