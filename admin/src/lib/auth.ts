import { cookies } from "next/headers";
import { ADMIN_COOKIE } from "./constants";

export { ADMIN_COOKIE };

export async function getAdminToken(): Promise<string | null> {
  const jar = await cookies();
  const value = jar.get(ADMIN_COOKIE)?.value?.trim();
  return value || null;
}

export function apiBaseUrl(): string {
  return (
    process.env.API_BASE_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000"
  );
}
