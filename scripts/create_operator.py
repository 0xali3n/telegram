#!/usr/bin/env python3
"""Create an admin operator (username + password) in Supabase."""

from __future__ import annotations

import getpass
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import auth_ops  # noqa: E402


def main() -> None:
    username = (sys.argv[1] if len(sys.argv) > 1 else input("Username: ")).strip()
    if len(sys.argv) > 2:
        password = sys.argv[2]
    else:
        password = getpass.getpass("Password: ")
        confirm = getpass.getpass("Confirm: ")
        if password != confirm:
            raise SystemExit("Passwords do not match")
    op = auth_ops.create_operator(username, password)
    print(f"Created operator id={op['id']} username={op['username']}")
    print("Sign in at the Next.js admin with this username/password.")


if __name__ == "__main__":
    main()
