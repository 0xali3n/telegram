const API_BASE = (process.env.API_BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const ADMIN_TOKEN = (process.env.ADMIN_API_TOKEN || "").trim();

export async function callNode(path: string, init: RequestInit = {}) {
  if (!ADMIN_TOKEN) throw new Error("ADMIN_API_TOKEN missing in portal env");
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Token": ADMIN_TOKEN,
      Authorization: `Bearer ${ADMIN_TOKEN}`,
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { detail: text || "Bad response" };
  }
  if (!res.ok) throw new Error(data.detail || data.error || `HTTP ${res.status}`);
  return data;
}
