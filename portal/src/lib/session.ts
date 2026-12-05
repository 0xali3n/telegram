import crypto from "node:crypto";
import { cookies } from "next/headers";

const PORTAL_COOKIE = "tgp_portal";
const MAX_AGE = 60 * 60 * 24 * 30;

function secret() {
  return (
    process.env.SESSION_SECRET ||
    process.env.ADMIN_API_TOKEN ||
    process.env.SUPABASE_SECRET_KEY ||
    "dev-session"
  );
}

function sign(payload: object): string {
  const raw = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret()).update(raw).digest("hex");
  return `${raw}.${sig}`;
}

function parse(token: string | undefined | null): Record<string, unknown> | null {
  if (!token || !token.includes(".")) return null;
  const idx = token.lastIndexOf(".");
  const raw = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expect = crypto.createHmac("sha256", secret()).update(raw).digest("hex");
  if (expect.length !== sig.length) return null;
  try {
    if (!crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(sig))) return null;
    const payload = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (Number(payload.exp || 0) < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function setPortalSession(data: { telegramId: number; username: string }) {
  const jar = await cookies();
  const token = sign({
    kind: "portal",
    tid: data.telegramId,
    u: data.username,
    exp: Math.floor(Date.now() / 1000) + MAX_AGE,
  });
  jar.set(PORTAL_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearPortalSession() {
  const jar = await cookies();
  jar.delete(PORTAL_COOKIE);
}

export async function getPortalSession(): Promise<{ telegramId: number; username: string } | null> {
  const jar = await cookies();
  const payload = parse(jar.get(PORTAL_COOKIE)?.value);
  if (!payload || payload.kind !== "portal") return null;
  return { telegramId: Number(payload.tid), username: String(payload.u || "") };
}

export { PORTAL_COOKIE };
