import { rewriteDraftDetailed, aiEnabled, openaiModel } from "./ai.js";
import { botToken, echoEnabled, echoMarker, env, telegramMode } from "./config.js";
import * as botFlow from "./botFlow.js";
import * as db from "./db.js";
import { buildEchoHtml } from "./formatPost.js";
import { moderationEnabled } from "./moderation.js";
import { PLAN_SYNC_MS } from "./plan.js";
import { looksRisky } from "./policyScan.js";
import { policyIndexStatus, ragEnabled } from "./policyRag.js";
import { warmPaymentQr } from "./paymentQr.js";
import {
  getBotId,
  getBotSnapshot,
  getBotUsername,
  setBotIdentity,
} from "./runtime.js";
import * as tg from "./tg.js";

export { getBotId, getBotSnapshot, getBotUsername };

export const pollStatus: Record<string, unknown> = {
  running: false,
  mode: "polling",
  last_error: null,
  updates_seen: 0,
  echoed: 0,
  deleted: 0,
  echo_enabled: true,
  allowed_joins: 0,
  left_unauthorized: 0,
};

let pollAbort: AbortController | null = null;

function shouldEcho(item: any, id: number, verifiedIds: Set<number>) {
  if (!echoEnabled()) return false;
  const text = (item.text || "").trim();
  if (!text) return false;
  if (item.chat_type !== "channel") return false;
  if (item.chat_id == null || !verifiedIds.has(Number(item.chat_id))) return false;
  if (echoMarker() && text.includes(echoMarker())) return false;
  if (item.from_is_bot || item.from_id === id) return false;
  return true;
}

type EchoBuild = { post: string } | { skip: true; reason: string };

async function buildEchoText(item: any): Promise<EchoBuild> {
  const raw = (item.text || "").trim();
  if (!aiEnabled()) {
    // Without AI, never republish risky raw drafts
    if (looksRisky(raw)) {
      pollStatus.ai_skipped = Number(pollStatus.ai_skipped || 0) + 1;
      return { skip: true, reason: "ai_off_risky_draft" };
    }
    return { post: buildEchoHtml(raw) };
  }
  try {
    const result = await rewriteDraftDetailed(raw);
    pollStatus.ai_rewrites = Number(pollStatus.ai_rewrites || 0) + 1;
    if (result.ragHits) {
      pollStatus.ai_rag_hits = Number(pollStatus.ai_rag_hits || 0) + result.ragHits;
    }
    if (result.sanitized) {
      pollStatus.ai_sanitized = Number(pollStatus.ai_sanitized || 0) + 1;
    }
    if (result.scrubbed) {
      pollStatus.ai_scrubbed = Number(pollStatus.ai_scrubbed || 0) + 1;
    }
    return { post: buildEchoHtml(result.text) };
  } catch (err: any) {
    pollStatus.last_error = `ai rewrite: ${err?.message || err}`;
    pollStatus.ai_errors = Number(pollStatus.ai_errors || 0) + 1;
    // Demo-safe: never echo the original if it looks like a betting/scam funnel
    if (looksRisky(raw)) {
      pollStatus.ai_skipped = Number(pollStatus.ai_skipped || 0) + 1;
      return { skip: true, reason: "ai_failed_risky_draft" };
    }
    return { post: buildEchoHtml(raw) };
  }
}

let verifiedCache: { at: number; ids: Set<number> } | null = null;
/** Full verified-channel scan at most once per day (days-level plan UI). */
const VERIFIED_TTL_MS = PLAN_SYNC_MS;
let slowSyncTimer: ReturnType<typeof setInterval> | null = null;
let lastSlowSyncAt = 0;

/** Drop RAM cache after admin pause/approve/connect — next need refetches once. */
export function invalidateVerifiedCache() {
  verifiedCache = null;
}

async function verifiedChannelIds(): Promise<Set<number>> {
  if (verifiedCache && Date.now() - verifiedCache.at < VERIFIED_TTL_MS) {
    return verifiedCache.ids;
  }
  const ids = await db.listVerifiedChannelIds();
  verifiedCache = { at: Date.now(), ids };
  pollStatus.verified_channels = ids.size;
  return ids;
}

/** Expire due plans + refresh verified set — max once per PLAN_SYNC_MS. */
export async function runSlowSync(force = false) {
  const now = Date.now();
  if (!force && now - lastSlowSyncAt < PLAN_SYNC_MS) return;
  lastSlowSyncAt = now;
  try {
    const n = await db.sweepExpiredPlans();
    pollStatus.last_expiry_sweep = new Date().toISOString();
    pollStatus.expired_marked = n;
  } catch (err: any) {
    pollStatus.last_error = `expiry sweep: ${err?.message || err}`;
  }
  try {
    verifiedCache = null;
    await verifiedChannelIds();
  } catch (err: any) {
    pollStatus.last_error = `verified refresh: ${err?.message || err}`;
  }
}

function startSlowSyncLoop() {
  if (slowSyncTimer) return;
  // Boot already did one sync — next pass in 24h
  slowSyncTimer = setInterval(() => {
    void runSlowSync(true);
  }, PLAN_SYNC_MS);
  slowSyncTimer.unref?.();
}

function stopSlowSyncLoop() {
  if (slowSyncTimer) clearInterval(slowSyncTimer);
  slowSyncTimer = null;
}

export async function handleUpdate(token: string, update: any) {
  pollStatus.updates_seen = Number(pollStatus.updates_seen || 0) + 1;
  pollStatus.echo_enabled = echoEnabled();
  const id = getBotId()!;
  const username = getBotUsername();

  // Fast paths first — never block button clicks on Supabase channel scans
  if (update.callback_query) {
    await botFlow.handleCallback(token, update.callback_query, username);
    return;
  }

  if (update.my_chat_member) {
    const result = await botFlow.handleMyChatMember(token, update, id);
    if (result?.action === "allowed") {
      pollStatus.allowed_joins = Number(pollStatus.allowed_joins || 0) + 1;
      verifiedCache = null; // membership may have changed
    } else if (result?.action === "left_unauthorized") {
      pollStatus.left_unauthorized = Number(pollStatus.left_unauthorized || 0) + 1;
      if (result.leave_error) pollStatus.last_error = `leave failed: ${result.leave_error}`;
    }
    return;
  }

  const msg = update.message;
  if (msg && msg.chat?.type === "private") {
    await botFlow.handlePrivateMessage(token, msg, username);
    return;
  }

  const item = tg.normalizeUpdate(update);
  if (!item || !(item.text || "").trim()) return;

  // Only channel posts need the verified-id list (echo)
  const verifiedIds = await verifiedChannelIds();
  if (shouldEcho(item, id, verifiedIds)) {
    const built = await buildEchoText(item);
    if ("skip" in built) {
      // Leave original draft so owner sees AI could not safely clean it
      pollStatus.last_error = `echo skipped: ${built.reason}`;
      return;
    }
    await tg.sendMessage(token, item.chat_id, built.post, { parse_mode: "HTML" });
    try {
      await tg.deleteMessage(token, item.chat_id, Number(item.message_id));
      pollStatus.deleted = Number(pollStatus.deleted || 0) + 1;
    } catch (delExc: any) {
      pollStatus.last_error = `posted ok, delete failed: ${delExc?.message || delExc}`;
    }
    pollStatus.echoed = Number(pollStatus.echoed || 0) + 1;
  }
}

async function bootBot() {
  await db.initDb();
  const token = botToken();
  const me = await tg.getMe(token);
  setBotIdentity(Number(me.id), me.username || "Ind_ProtectionBot", me.first_name || "Ind Protection");
  await botFlow.registerBotCommands(token);
  pollStatus.ai_enabled = aiEnabled();
  pollStatus.ai_model = aiEnabled() ? openaiModel() : null;
  pollStatus.ai_rag = ragEnabled();
  pollStatus.ai_moderation = moderationEnabled();
  pollStatus.ai_policy_index = policyIndexStatus();
  // One boot sync only — then once per day via startSlowSyncLoop
  try {
    const n = await db.sweepExpiredPlans();
    pollStatus.last_expiry_sweep = new Date().toISOString();
    pollStatus.expired_marked = n;
    lastSlowSyncAt = Date.now();
  } catch {
    /* optional */
  }
  try {
    verifiedCache = null;
    await verifiedChannelIds();
  } catch {
    pollStatus.verified_channels = 0;
  }
  try {
    const pay = await db.getPaymentSettings(true);
    await warmPaymentQr(pay.trc20_address);
  } catch {
    /* optional */
  }
  return token;
}

async function pollLoop(signal: AbortSignal) {
  let offset: number | undefined;
  pollStatus.running = true;
  pollStatus.mode = "polling";
  pollStatus.last_error = null;

  try {
    const token = await bootBot();
    await tg.deleteWebhook(token, false);
  } catch (exc: any) {
    pollStatus.last_error = String(exc?.message || exc);
    pollStatus.running = false;
    return;
  }

  while (!signal.aborted) {
    try {
      const token = botToken();
      const updates = await tg.getUpdates(token, offset, 25);
      for (const update of updates) {
        offset = Number(update.update_id) + 1;
        await handleUpdate(token, update);
      }
      pollStatus.last_error = null;
    } catch (exc: any) {
      if (signal.aborted) break;
      pollStatus.last_error = String(exc?.message || exc);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  pollStatus.running = false;
}

async function webhookBoot() {
  pollStatus.mode = "webhook";
  pollStatus.running = true;
  pollStatus.last_error = null;
  try {
    const token = await bootBot();
    const url = env("WEBHOOK_URL");
    if (!url.startsWith("https://")) {
      throw new Error("WEBHOOK_URL must be https://… (set domain + SSL first)");
    }
    const secret = env("WEBHOOK_SECRET") || undefined;
    await tg.setWebhook(token, url, secret);
    const info = await tg.getWebhookInfo(token);
    pollStatus.webhook_url = info.url;
    pollStatus.webhook_pending = info.pending_update_count;
  } catch (exc: any) {
    pollStatus.last_error = String(exc?.message || exc);
    pollStatus.running = false;
  }
}

export async function startTelegram() {
  const mode = telegramMode();
  pollStatus.mode = mode;
  startSlowSyncLoop();
  if (mode === "webhook") {
    await webhookBoot();
    return;
  }
  pollAbort = new AbortController();
  void pollLoop(pollAbort.signal);
}

export function stopTelegram() {
  stopSlowSyncLoop();
  pollAbort?.abort();
  pollAbort = null;
  pollStatus.running = false;
}
