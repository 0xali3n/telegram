import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  env,
  paymentNetworkLabel as envPaymentNetwork,
  paymentTrc20Address as envPaymentAddress,
} from "./config.js";
import {
  applyExpiryInPlace,
  daysRemaining,
  isPlanLive,
  nextPeriodBounds,
  PLAN_SYNC_MS,
  resolveExpiresAt,
  resolveStartedAt,
} from "./plan.js";

export type PaymentSettings = {
  id: number;
  network_label: string;
  trc20_address: string;
  updated_at?: string | null;
};

let paymentCache: { at: number; value: PaymentSettings } | null = null;
/** Wallet rarely changes — daily cache (same cadence as plan sync). */
const PAYMENT_CACHE_MS = PLAN_SYNC_MS;

function toPaymentSettings(row: {
  id?: number;
  network_label?: string | null;
  trc20_address: string;
  updated_at?: string | null;
}): PaymentSettings {
  return {
    id: Number(row.id || 1),
    network_label: String(row.network_label || "USDT · TRC20").trim() || "USDT · TRC20",
    trc20_address: String(row.trc20_address || "").trim(),
    updated_at: row.updated_at || null,
  };
}

function envPaymentFallback(): PaymentSettings {
  return toPaymentSettings({
    id: 1,
    network_label: envPaymentNetwork(),
    trc20_address: envPaymentAddress(),
  });
}

/**
 * Wallet from Supabase `payment_settings` (edit there only).
 * QR is generated dynamically from the address — change wallet in SQL → new QR next payment.
 */
export async function getPaymentSettings(force = false): Promise<PaymentSettings> {
  if (!force && paymentCache && Date.now() - paymentCache.at < PAYMENT_CACHE_MS) {
    return paymentCache.value;
  }
  try {
    const { data, error } = await getClient()
      .from("payment_settings")
      .select("id,network_label,trc20_address,updated_at")
      .eq("id", 1)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (data?.trc20_address) {
      const value = toPaymentSettings(data);
      paymentCache = { at: Date.now(), value };
      return value;
    }
  } catch (err) {
    console.warn("payment_settings read failed — using env fallback", (err as any)?.message || err);
  }
  const value = envPaymentFallback();
  paymentCache = { at: Date.now(), value };
  return value;
}

export function clearPaymentSettingsCache() {
  paymentCache = null;
}

export const PLANS: Record<
  string,
  { code: string; name: string; max_channels: number; price_label: string; price_amount: number }
> = {
  "1ch": { code: "1ch", name: "1 Channel", max_channels: 1, price_label: "₹499 / month", price_amount: 499 },
  "3ch": { code: "3ch", name: "3 Channels", max_channels: 3, price_label: "₹999 / month", price_amount: 999 },
  "5ch": { code: "5ch", name: "5 Channels", max_channels: 5, price_label: "₹1499 / month", price_amount: 1499 },
};

let client: SupabaseClient | null = null;

function nowIso() {
  return new Date().toISOString();
}

export function getClient() {
  if (client) return client;
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_SECRET_KEY");
  if (key.startsWith("sb_publishable_")) throw new Error("Need SECRET key, not publishable");
  client = createClient(url, key);
  return client;
}

export async function initDb() {
  await getClient().from("users").select("telegram_id").limit(1);
}

function channelsList(user: any): any[] {
  if (!user) return [];
  if (Array.isArray(user.channels)) return user.channels.filter((c: any) => c && typeof c === "object");
  if (user.channel_username) {
    return [
      {
        username: user.channel_username,
        chat_id: user.channel_chat_id,
        title: user.channel_title,
        status: user.channel_status || "pending",
        verified_at: user.channel_verified_at,
        telegram_id: user.telegram_id,
      },
    ];
  }
  return [];
}

function primaryFromList(channels: any[]) {
  if (!channels.length) {
    return {
      channel_username: null,
      channel_chat_id: null,
      channel_title: null,
      channel_status: null,
      channel_verified_at: null,
    };
  }
  const ordered = [...channels].sort((a, b) => {
    const av = a.status === "verified" ? 0 : 1;
    const bv = b.status === "verified" ? 0 : 1;
    return av - bv || String(a.username || "").localeCompare(String(b.username || ""));
  });
  const top = ordered[0];
  return {
    channel_username: top.username ?? null,
    channel_chat_id: top.chat_id ?? null,
    channel_title: top.title ?? null,
    channel_status: top.status ?? null,
    channel_verified_at: top.verified_at ?? null,
  };
}

async function saveChannels(telegramId: number, channels: any[]) {
  await getClient()
    .from("users")
    .update({ channels, updated_at: nowIso(), ...primaryFromList(channels) })
    .eq("telegram_id", telegramId);
  return getUser(telegramId);
}

export async function getUser(telegramId: number) {
  const { data } = await getClient().from("users").select("*").eq("telegram_id", telegramId).limit(1);
  const user = data?.[0] || null;
  // Days-left is local math only — never write expiry on every read
  if (user) applyExpiryInPlace(user);
  return user;
}

/** One Supabase round-trip for bot UX (subscription + channels). */
export async function getUserBundle(telegramId: number) {
  const user = await getUser(telegramId);
  const channels = channelsList(user).map((ch) => ({ ...ch, telegram_id: telegramId }));
  channels.reverse();
  const live = isPlanLive(user);
  const sub = live
    ? {
        telegram_id: telegramId,
        plan_code: user!.selected_plan,
        status: "active" as const,
        paid_at: user!.paid_at,
        started_at: resolveStartedAt(user),
        expires_at: resolveExpiresAt(user),
      }
    : null;
  return {
    user: user || null,
    channels,
    verified: channels.filter((c) => c.status === "verified"),
    pending: channels.filter((c) => c.status === "pending"),
    sub,
    flow: user?.flow_state || "idle",
    selectedPlan: user?.selected_plan || null,
  };
}

export async function upsertUser(telegramId: number, username?: string | null, firstName?: string | null) {
  const existing = await getUser(telegramId);
  if (existing) {
    await getClient()
      .from("users")
      .update({ username, first_name: firstName, updated_at: nowIso() })
      .eq("telegram_id", telegramId);
    return;
  }
  await getClient().from("users").insert({
    telegram_id: telegramId,
    username,
    first_name: firstName,
    flow_state: "idle",
    plan_status: "none",
    payment_status: "none",
    channels: [],
    created_at: nowIso(),
    updated_at: nowIso(),
  });
}

export async function setFlow(telegramId: number, flowState: string, selectedPlan?: string | null) {
  const payload: Record<string, unknown> = { flow_state: flowState, updated_at: nowIso() };
  if (selectedPlan !== undefined) payload.selected_plan = selectedPlan;
  await getClient().from("users").update(payload).eq("telegram_id", telegramId);
}

export async function markPlanExpired(telegramId: number) {
  await getClient()
    .from("users")
    .update({ plan_status: "expired", updated_at: nowIso() })
    .eq("telegram_id", telegramId);
}

/**
 * Rare batch write: mark due plans expired in Supabase.
 * Call at most once per day — UI already treats past plan_expires_at as dead in RAM.
 */
export async function sweepExpiredPlans(): Promise<number> {
  const { data } = await getClient()
    .from("users")
    .select("telegram_id,plan_status,plan_expires_at,paid_at,plan_started_at")
    .eq("plan_status", "active");
  const due: number[] = [];
  for (const row of data || []) {
    if (applyExpiryInPlace(row)) due.push(Number(row.telegram_id));
  }
  if (!due.length) return 0;
  // Chunked updates — one write per expired user (rare)
  await Promise.all(due.map((id) => markPlanExpired(id).catch(() => undefined)));
  return due.length;
}

export async function createSubscription(telegramId: number, planCode: string) {
  const plan = PLANS[planCode];
  const user = await getUser(telegramId);
  const renewing = isPlanLive(user);
  const payload: Record<string, unknown> = {
    selected_plan: planCode,
    plan_status: renewing ? "active" : "pending_payment",
    payment_amount: plan.price_amount,
    payment_method: "manual",
    payment_status: "pending",
    updated_at: nowIso(),
  };
  if (!renewing) {
    payload.paid_at = null;
    payload.plan_started_at = null;
    payload.plan_expires_at = null;
  }
  await getClient().from("users").update(payload).eq("telegram_id", telegramId);
  return telegramId;
}

/** User tapped “I’ve paid” — waiting for operator approval. */
export async function markPaymentSubmitted(telegramId: number) {
  const user = await getUser(telegramId);
  if (!user) return null;
  if (!user.selected_plan) return null;
  const renewing = isPlanLive(user);
  await getClient()
    .from("users")
    .update({
      // Keep live access during renew; first-time buyers stay pending
      plan_status: renewing ? "active" : "pending_payment",
      payment_status: "pending",
      payment_method: "usdt_trc20",
      flow_state: "await_review",
      updated_at: nowIso(),
    })
    .eq("telegram_id", telegramId);
  return getUser(telegramId);
}

/** Operator confirms USDT received → plan goes live / extends 30 days. */
export async function markSubscriptionPaid(telegramId: number) {
  const user = await getUser(telegramId);
  if (!user) return null;
  if (!user.selected_plan && user.plan_status === "none") return null;
  const bounds = nextPeriodBounds(user);
  const hasChannel = channelsList(user).some((c) => c.status === "verified" || c.status === "pending");
  await getClient()
    .from("users")
    .update({
      plan_status: "active",
      payment_status: "paid",
      paid_at: nowIso(),
      plan_started_at: bounds.startedAt,
      plan_expires_at: bounds.expiresAt,
      flow_state: hasChannel ? "idle" : "await_verify",
      updated_at: nowIso(),
    })
    .eq("telegram_id", telegramId);
  return getActiveSubscription(telegramId);
}

export async function listPendingPayments() {
  const { data } = await getClient()
    .from("users")
    .select(
      "telegram_id,username,first_name,selected_plan,plan_status,payment_status,payment_amount,channel_username,channel_title,updated_at,created_at"
    )
    .eq("payment_status", "pending")
    .order("updated_at", { ascending: false });
  return data || [];
}

export async function setChannelPaused(chatId: number, paused: boolean) {
  const target = await getChannelByChatId(chatId);
  if (!target) return null;
  const tid = Number(target.telegram_id);
  const channels = channelsList(await getUser(tid));
  let updated: any = null;
  for (const ch of channels) {
    if (ch.chat_id != null && Number(ch.chat_id) === chatId) {
      ch.paused = paused;
      if (paused && ch.status === "verified") ch.status = "paused";
      if (!paused && ch.status === "paused") ch.status = "verified";
      updated = ch;
    }
  }
  if (!updated) return null;
  await saveChannels(tid, channels);
  updated.telegram_id = tid;
  return updated;
}

export async function getActiveSubscription(telegramId: number) {
  const user = await getUser(telegramId);
  if (!isPlanLive(user)) return null;
  return {
    telegram_id: telegramId,
    plan_code: user!.selected_plan,
    status: "active",
    paid_at: user!.paid_at,
    started_at: resolveStartedAt(user),
    expires_at: resolveExpiresAt(user),
  };
}

export async function addChannel(telegramId: number, username: string) {
  username = username.replace(/^@/, "").toLowerCase();
  const user = (await getUser(telegramId)) || {};
  const channels = channelsList(user);
  let found = false;
  for (const ch of channels) {
    if (String(ch.username || "").toLowerCase() === username) {
      ch.status = "pending";
      ch.chat_id = null;
      ch.title = null;
      ch.verified_at = null;
      found = true;
      break;
    }
  }
  if (!found) {
    channels.push({ username, chat_id: null, title: null, status: "pending", verified_at: null });
  }
  await saveChannels(telegramId, channels);
  return (await listChannels(telegramId)).find((c) => c.username === username)!;
}

export async function listChannels(telegramId: number) {
  const user = await getUser(telegramId);
  const out = channelsList(user);
  for (const ch of out) ch.telegram_id = telegramId;
  return out.reverse();
}

export async function markChannelVerified(
  telegramId: number,
  username: string,
  chatId: number,
  title?: string | null
) {
  username = username.replace(/^@/, "").toLowerCase();
  const now = nowIso();
  const channels = channelsList(await getUser(telegramId));
  let updated: any = null;
  for (const ch of channels) {
    if (String(ch.username || "").toLowerCase() === username) {
      ch.status = "verified";
      ch.chat_id = chatId;
      ch.title = title;
      ch.verified_at = now;
      updated = ch;
      break;
    }
  }
  if (!updated) {
    updated = { username, chat_id: chatId, title, status: "verified", verified_at: now };
    channels.push(updated);
  }
  await saveChannels(telegramId, channels);
  updated.telegram_id = telegramId;
  return updated;
}

export async function listVerifiedChannelIds(): Promise<Set<number>> {
  const { data } = await getClient().from("users").select("*").eq("plan_status", "active");
  const ids = new Set<number>();
  for (const user of data || []) {
    // Local date check only — persistence happens in sweepExpiredPlans (2h)
    if (!isPlanLive(user)) continue;
    for (const ch of channelsList(user)) {
      if (ch.paused) continue;
      if (ch.status === "verified" && ch.chat_id != null) ids.add(Number(ch.chat_id));
    }
    if (
      user.channel_status === "verified" &&
      user.channel_chat_id &&
      !channelsList(user).some(
        (c) => Number(c.chat_id) === Number(user.channel_chat_id) && c.paused
      )
    ) {
      ids.add(Number(user.channel_chat_id));
    }
  }
  return ids;
}

export async function isChannelAllowed(chatId: number, username?: string | null) {
  const verified = await listVerifiedChannelIds();
  if (verified.has(chatId)) return true;
  const uname = (username || "").replace(/^@/, "").toLowerCase() || null;
  const { data } = await getClient().from("users").select("*").eq("plan_status", "active");
  for (const user of data || []) {
    for (const ch of channelsList(user)) {
      if (ch.status !== "pending") continue;
      if (uname && String(ch.username || "").toLowerCase() === uname) return true;
      if (ch.chat_id != null && Number(ch.chat_id) === chatId) return true;
    }
    if (
      user.channel_status === "pending" &&
      uname &&
      String(user.channel_username || "").toLowerCase() === uname
    ) {
      return true;
    }
  }
  return false;
}

export async function listAllChannels() {
  const { data } = await getClient().from("users").select("*").order("updated_at", { ascending: false });
  const out: any[] = [];
  for (const user of data || []) {
    applyExpiryInPlace(user);
    const tid = Number(user.telegram_id);
    const active = isPlanLive(user);
    let chans = channelsList(user);
    if (!chans.length && user.channel_username) {
      chans = [
        {
          username: user.channel_username,
          chat_id: user.channel_chat_id,
          title: user.channel_title,
          status: user.channel_status,
          verified_at: user.channel_verified_at,
        },
      ];
    }
    for (const ch of chans) {
      const status = ch.status || null;
      out.push({
        ...ch,
        telegram_id: tid,
        owner_username: user.username,
        plan_status: user.plan_status,
        selected_plan: user.selected_plan,
        has_active_subscription: active,
        paused: Boolean(ch.paused) || status === "paused",
        // Derived locally — avoids N+1 Supabase/Telegram calls per channel
        allowed_now:
          status === "verified" && active && !ch.paused && ch.chat_id != null
            ? true
            : status === "pending" && active,
      });
    }
  }
  return out;
}

export async function adminOverviewStats() {
  // One users table scan → derive customer + channel stats (no N+1)
  const { data } = await getClient().from("users").select("*").order("updated_at", { ascending: false });
  const rows = data || [];
  const users = rows.map((user) => {
    applyExpiryInPlace(user);
    const expiresAt = resolveExpiresAt(user);
    const startedAt = resolveStartedAt(user);
    return {
      telegram_id: user.telegram_id,
      username: user.username,
      first_name: user.first_name,
      flow_state: user.flow_state,
      selected_plan: user.selected_plan,
      plan_status: user.plan_status,
      payment_status: user.payment_status,
      payment_amount: user.payment_amount,
      paid_at: user.paid_at,
      plan_started_at: startedAt,
      plan_expires_at: expiresAt,
      days_remaining: daysRemaining(expiresAt),
      channel_username: user.channel_username,
      channel_chat_id: user.channel_chat_id,
      channel_title: user.channel_title,
      channel_status: user.channel_status,
      channel_verified_at: user.channel_verified_at,
      updated_at: user.updated_at,
      created_at: user.created_at,
    };
  });
  const channels: any[] = [];
  for (const user of rows) {
    applyExpiryInPlace(user);
    const tid = Number(user.telegram_id);
    const active = isPlanLive(user);
    let chans = channelsList(user);
    if (!chans.length && user.channel_username) {
      chans = [
        {
          username: user.channel_username,
          chat_id: user.channel_chat_id,
          title: user.channel_title,
          status: user.channel_status,
          verified_at: user.channel_verified_at,
        },
      ];
    }
    for (const ch of chans) {
      channels.push({
        ...ch,
        telegram_id: tid,
        owner_username: user.username,
        plan_status: user.plan_status,
        selected_plan: user.selected_plan,
        has_active_subscription: active,
        allowed_now:
          ch.status === "verified" && active && ch.chat_id != null
            ? true
            : ch.status === "pending" && active,
      });
    }
  }
  return {
    users,
    channels,
    stats: {
      customers: users.length,
      active_plans: users.filter((u) => u.plan_status === "active").length,
      pending_payment: users.filter((u) => u.payment_status === "pending").length,
      verified_channels: channels.filter((c) => c.status === "verified" && !c.paused).length,
      pending_channels: channels.filter((c) => c.status === "pending").length,
      paused_channels: channels.filter((c) => c.paused || c.status === "paused").length,
    },
  };
}

export async function getChannelByChatId(chatId: number) {
  return (await listAllChannels()).find((c) => c.chat_id != null && Number(c.chat_id) === chatId) || null;
}

export async function revokeChannel(chatId?: number | null, username?: string | null) {
  let target =
    chatId != null
      ? await getChannelByChatId(chatId)
      : (await listAllChannels()).find(
          (c) => String(c.username || "").toLowerCase() === String(username || "").replace(/^@/, "").toLowerCase()
        );
  if (!target) return null;
  const tid = Number(target.telegram_id);
  const uname = String(target.username || "").toLowerCase();
  const channels = channelsList(await getUser(tid));
  let revoked: any = null;
  for (const ch of channels) {
    if (
      String(ch.username || "").toLowerCase() === uname ||
      (chatId != null && ch.chat_id != null && Number(ch.chat_id) === chatId)
    ) {
      ch.status = "revoked";
      revoked = ch;
    }
  }
  if (!revoked) return null;
  await saveChannels(tid, channels);
  revoked.telegram_id = tid;
  return revoked;
}

export async function getOperatorByUsername(username: string) {
  const { data } = await getClient()
    .from("operators")
    .select("*")
    .eq("username", username.trim().toLowerCase())
    .limit(1);
  return data?.[0] || null;
}

export async function createOperator(username: string, password: string) {
  const { data, error } = await getClient()
    .from("operators")
    .insert({
      username: username.trim().toLowerCase(),
      password,
      created_at: nowIso(),
      updated_at: nowIso(),
    })
    .select("*")
    .limit(1);
  if (error) throw error;
  return data![0];
}

export async function listUsersAdmin() {
  const { data } = await getClient()
    .from("users")
    .select(
      "telegram_id,username,first_name,flow_state,selected_plan,plan_status,payment_status,payment_amount,paid_at,channel_username,channel_chat_id,channel_title,channel_status,channel_verified_at,updated_at,created_at"
    )
    .order("updated_at", { ascending: false });
  return data || [];
}

export async function profileSummary(telegramId: number) {
  const user = await getUser(telegramId);
  if (!user) return "No profile yet. Send /start";
  const channels = await listChannels(telegramId);
  const plan = PLANS[user.selected_plan || ""] || {};
  const lines = [
    "Your profile",
    `Name: ${user.first_name || "—"}`,
    user.username ? `Telegram: @${user.username}` : "Telegram: —",
    `Plan: ${(plan as any).name || user.selected_plan || "—"} (${user.plan_status || "none"})`,
    `Payment: ${user.payment_status || "none"}${user.payment_amount != null ? ` · ₹${user.payment_amount}` : ""}`,
  ];
  if (user.paid_at) {
    try {
      lines.push(
        `Paid: ${new Date(user.paid_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`
      );
    } catch {
      lines.push(`Paid: ${String(user.paid_at).slice(0, 10)}`);
    }
  }
  lines.push("Channels:");
  if (!channels.length) lines.push("• none yet");
  else {
    for (const ch of channels) {
      let bit = `• @${ch.username} · ${ch.status}`;
      if (ch.title) bit += ` · ${ch.title}`;
      lines.push(bit);
    }
  }
  return lines.join("\n");
}
