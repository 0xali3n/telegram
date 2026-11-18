import { NextResponse } from "next/server";
import { ADMIN_COOKIE } from "@/lib/constants";
import { verifyAdminToken } from "@/lib/api";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const token = String(body.token || "").trim();
  if (!token) {
    return NextResponse.json({ ok: false, error: "Token required" }, { status: 400 });
  }

  const ok = await verifyAdminToken(token);
  if (!ok) {
    return NextResponse.json(
      { ok: false, error: "Invalid admin token (FastAPI rejected it)" },
      { status: 401 }
    );
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}
