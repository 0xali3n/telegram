import { NextResponse } from "next/server";
import { ADMIN_COOKIE, SESSION_MAX_AGE_SEC } from "@/lib/constants";
import { apiBaseUrl } from "@/lib/auth";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  if (!username || !password) {
    return NextResponse.json(
      { ok: false, error: "Username and password required" },
      { status: 400 }
    );
  }

  const res = await fetch(`${apiBaseUrl()}/admin/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return NextResponse.json(
      { ok: false, error: data.detail || data.error || "Invalid login" },
      { status: res.status }
    );
  }

  const token = String(data.token || "");
  if (!token) {
    return NextResponse.json({ ok: false, error: "No session returned" }, { status: 502 });
  }

  const out = NextResponse.json({
    ok: true,
    operator: data.operator,
    expires_in: data.expires_in || SESSION_MAX_AGE_SEC,
  });
  out.cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  });
  return out;
}
