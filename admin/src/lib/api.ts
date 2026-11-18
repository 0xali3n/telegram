import { apiBaseUrl, getAdminToken } from "./auth";
import type { BotInfo, ChannelRow, Health, Overview, UserRow } from "./types";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function adminFetch(path: string, init: RequestInit = {}) {
  const token = await getAdminToken();
  if (!token) throw new ApiError(401, "Not signed in");
  const res = await fetch(`${apiBaseUrl()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "X-Admin-Token": token,
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new ApiError(res.status, text || res.statusText);
  }
  return res.json();
}

export async function fetchHealth(): Promise<Health> {
  const res = await fetch(`${apiBaseUrl()}/health`, { cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, "Health check failed");
  return res.json();
}

export async function fetchBot(): Promise<BotInfo> {
  const res = await fetch(`${apiBaseUrl()}/bot`, { cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, "Bot check failed");
  return res.json();
}

export async function fetchOverview(): Promise<Overview> {
  return adminFetch("/admin/overview");
}

export async function fetchUsers(): Promise<UserRow[]> {
  const data = await adminFetch("/admin/users");
  return data.users || [];
}

export async function fetchChannels(): Promise<ChannelRow[]> {
  const data = await adminFetch("/admin/channels");
  return data.channels || [];
}

export async function fetchIncoming(limit = 40) {
  const res = await fetch(`${apiBaseUrl()}/incoming?limit=${limit}`, { cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, "Incoming feed failed");
  return res.json();
}

export async function revokeChannel(chatId: number) {
  return adminFetch(`/admin/channels/${chatId}`, { method: "DELETE" });
}

export async function pauseChannel(chatId: number) {
  return adminFetch(`/admin/channels/${chatId}/pause`, { method: "POST" });
}

export async function resumeChannel(chatId: number) {
  return adminFetch(`/admin/channels/${chatId}/resume`, { method: "POST" });
}

export async function markUserPaid(telegramId: number) {
  return adminFetch(`/admin/users/${telegramId}/mark-paid`, { method: "POST" });
}

export async function updatePaymentSettings(body: {
  trc20_address: string;
  network_label?: string;
  qr_image_url?: string | null;
}) {
  return adminFetch("/admin/payment-settings", {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function verifySession(token: string): Promise<boolean> {
  const res = await fetch(`${apiBaseUrl()}/admin/auth/me`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "X-Admin-Token": token,
    },
    cache: "no-store",
  });
  return res.ok;
}
