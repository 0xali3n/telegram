import { cookies } from "next/headers";

const ADMIN_COOKIE = "tgp_admin";
const MAX_AGE = 60 * 60 * 24 * 30;

export function apiBaseUrl() {
  return (process.env.API_BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
}

export async function setAdminSession(tokenFromApi: string) {
  const jar = await cookies();
  jar.set(ADMIN_COOKIE, tokenFromApi, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearAdminSession() {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
}

export async function getAdminToken(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(ADMIN_COOKIE)?.value?.trim() || null;
}

export { ADMIN_COOKIE };
