"""Operator username/password + signed session tokens for the admin console."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Optional

import db
import tg

# Long-lived admin sessions (30 days)
SESSION_TTL_SEC = 60 * 60 * 24 * 30
_PBKDF2_ROUNDS = 200_000


def _session_secret() -> str:
    tg.load_env()
    secret = (
        os.environ.get("SESSION_SECRET", "").strip()
        or os.environ.get("ADMIN_API_TOKEN", "").strip()
    )
    if not secret:
        raise ValueError("SESSION_SECRET or ADMIN_API_TOKEN required for sessions")
    return secret


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        _PBKDF2_ROUNDS,
    )
    return f"pbkdf2_sha256${_PBKDF2_ROUNDS}${salt}${dk.hex()}"


def verify_password(password: str, password_hash: str) -> bool:
    try:
        algo, rounds_s, salt, digest = password_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        rounds = int(rounds_s)
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt.encode("utf-8"),
            rounds,
        )
        return hmac.compare_digest(dk.hex(), digest)
    except Exception:
        return False


def create_operator(username: str, password: str) -> dict:
    username = username.strip().lower()
    if len(username) < 3:
        raise ValueError("username too short")
    if len(password) < 8:
        raise ValueError("password must be at least 8 characters")
    existing = db.get_operator_by_username(username)
    if existing:
        raise ValueError("username already exists")
    return db.create_operator(username, hash_password(password))


def authenticate_operator(username: str, password: str) -> Optional[dict]:
    row = db.get_operator_by_username(username.strip().lower())
    if not row:
        return None
    if not verify_password(password, row["password_hash"]):
        return None
    return row


def issue_session(operator: dict) -> str:
    payload = {
        "oid": int(operator["id"]),
        "u": operator["username"],
        "exp": int(time.time()) + SESSION_TTL_SEC,
    }
    raw = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode()
    sig = hmac.new(
        _session_secret().encode("utf-8"),
        raw.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{raw}.{sig}"


def parse_session(token: str) -> Optional[dict]:
    if not token or "." not in token:
        return None
    raw, sig = token.rsplit(".", 1)
    expect = hmac.new(
        _session_secret().encode("utf-8"),
        raw.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expect, sig):
        return None
    try:
        payload = json.loads(base64.urlsafe_b64decode(raw.encode()).decode())
    except Exception:
        return None
    if int(payload.get("exp") or 0) < int(time.time()):
        return None
    return payload
