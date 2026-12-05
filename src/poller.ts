import { botToken, echoEnabled, echoMarker, env, telegramMode } from "./config.js";
import * as botFlow from "./botFlow.js";
import * as db from "./db.js";
import { PLAN_SYNC_MS } from "./plan.js";
import { warmPaymentQr } from "./paymentQr.js";
import {
  getBotId,
  getBotSnapshot,
  getBotUsername,
  setBotIdentity,
} from "./runtime.js";
import {
  buildTipTeaserHtml,
  storeTip,
  tipRevealKeyboard,
} from "./tipReveal.js";
import * as tg from "./tg.js";

export { getBotId, getBotSnapshot, getBotUsername };

export const pollStatus: Record<string, unknown> = {
  running: false,
  mode: "polling",
  last_error: null,
  updates_seen: 0,
  echoed: 0,
  deleted: 0,
  ignored_clean: 0,
  ignored_media: 0,
  echo_enabled: true,
  allowed_joins: 0,
  left_unauthorized: 0,
  audience_joins: 0,
  audience_leaves: 0,
};

let pollAbort: AbortController | null = null;

/**
 * Every channel post → public button teaser only; full admin text + photo
 * go into ephemeral (exact copy, no AI rewrite). Albums still skipped.
 */
function shouldConsider(item: any, id: number, verifiedIds: Set<number>): string | true {
  if (!echoEnabled()) return "echo_disabled";
  if (item.chat_type !== "channel") return "not_channel";
  if (item.chat_id == null || !verifiedIds.has(Number(item.chat_id))) {
    return `not_verified chat=${item.chat_id}`;
  }
  if (item.from_is_bot || item.from_id === id) return "from_bot";
  // Albums: leave alone (multi-message)
  if (item.media_group_id) return "album";
  const text = (item.text || "").trim();
  if (!text && !item.has_photo) return "empty";
  if (text && echoMarker() && text.includes(echoMarker())) return "own_stamp";
  return true;
}

type EchoBuild =
  | { post: string; photoFileId: string | null }
  | { skip: true; reason: string };

/** Exact admin payload for ephemeral — no AI, no stamp rewrite. */
function buildEchoPayload(item: any): EchoBuild {
  const raw = (item.text || "").trim();
  const photoFileId = item.photo_file_id ? String(item.photo_file_id) : null;
  if (!raw && !photoFileId) return { skip: true, reason: "empty" };
  pollStatus.passthrough = Number(pollStatus.passthrough || 0) + 1;
  return { post: raw, photoFileId };
}

let verifiedCache: { at: number; ids: Set<number> } | null = null;
const VERIFIED_TTL_MS = PLAN_SYNC_MS;
let slowSyncTimer: ReturnType<typeof setInterval> | null = null;
let lastSlowSyncAt = 0;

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
    const pruned = await db.pruneExpiredTips();
    if (pruned) pollStatus.tips_pruned = Number(pollStatus.tips_pruned || 0) + pruned;
  } catch (err: any) {
    console.warn("tip prune failed", err?.message || err);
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
  slowSyncTimer = setInterval(() => {
    void runSlowSync(true);
  }, PLAN_SYNC_MS);
  slowSyncTimer.unref?.();
}

function stopSlowSyncLoop() {
  if (slowSyncTimer) clearInterval(slowSyncTimer);
  slowSyncTimer = null;
}

async function publishClean(
  token: string,
  item: any,
  built: { post: string; photoFileId: string | null }
) {
  // Public: lock + button only (never the admin photo / full text).
  // Ephemeral: exact admin text + photo file_id after tap.
  const fullTip = built.post;
  const labelSrc = fullTip || (built.photoFileId ? "photo" : "");
  const chatId = Number(item.chat_id);
  const teaser = await buildTipTeaserHtml(fullTip, chatId);
  // Initial keyboard tip:view — rewritten to tip:{mid} after send
  const tipKb = await tipRevealKeyboard(labelSrc, null, chatId);

  const sent = await tg.sendMessage(token, item.chat_id, teaser, {
    parse_mode: "HTML",
    protect_content: true,
    reply_markup: tipKb,
  });

  const mid = Number(sent?.message_id || 0);
  if (mid) {
    await storeTip(chatId, mid, fullTip, built.photoFileId);
    try {
      await tg.editMessageReplyMarkup(
        token,
        chatId,
        mid,
        await tipRevealKeyboard(labelSrc, mid, chatId)
      );
    } catch (editErr: any) {
      console.warn("tip keyboard mid-bind failed", editErr?.message || editErr);
    }
  }

  try {
    await tg.deleteMessage(token, item.chat_id, Number(item.message_id));
    pollStatus.deleted = Number(pollStatus.deleted || 0) + 1;
  } catch (delExc: any) {
    pollStatus.last_error = `posted ok, delete failed: ${delExc?.message || delExc}`;
  }
  pollStatus.echoed = Number(pollStatus.echoed || 0) + 1;
}

export async function handleUpdate(token: string, update: any) {
  pollStatus.updates_seen = Number(pollStatus.updates_seen || 0) + 1;
  pollStatus.echo_enabled = echoEnabled();
  const id = getBotId()!;
  const username = getBotUsername();

  if (update.callback_query) {
    await botFlow.handleCallback(token, update.callback_query, username);
    return;
  }

  if (update.my_chat_member) {
    const result = await botFlow.handleMyChatMember(token, update, id);
    if (result?.action === "allowed") {
      pollStatus.allowed_joins = Number(pollStatus.allowed_joins || 0) + 1;
      verifiedCache = null;
    } else if (result?.action === "left_unauthorized") {
      pollStatus.left_unauthorized = Number(pollStatus.left_unauthorized || 0) + 1;
      if (result.leave_error) pollStatus.last_error = `leave failed: ${result.leave_error}`;
    }
    return;
  }

  if (update.chat_member) {
    const result = await botFlow.handleChatMember(token, update, id);
    if (result?.action === "joined") {
      pollStatus.audience_joins = Number(pollStatus.audience_joins || 0) + 1;
    } else if (result?.action === "left") {
      pollStatus.audience_leaves = Number(pollStatus.audience_leaves || 0) + 1;
    }
    return;
  }

  const msg = update.message;
  if (msg && msg.chat?.type === "private") {
    await botFlow.handlePrivateMessage(token, msg, username);
    return;
  }

  const item = tg.normalizeUpdate(update);
  if (!item) return;

  // Albums still skipped (multi-message). Photo-only now goes through ephemeral.
  if (item.chat_type === "channel" && item.media_group_id) {
    const verifiedIds = await verifiedChannelIds();
    if (verifiedIds.has(Number(item.chat_id))) {
      pollStatus.ignored_media = Number(pollStatus.ignored_media || 0) + 1;
    }
    return;
  }

  if (!(item.text || "").trim() && !item.has_photo) return;

  const verifiedIds = await verifiedChannelIds();
  const consider = shouldConsider(item, id, verifiedIds);
  if (consider !== true) {
    if (item.chat_type === "channel") {
      pollStatus.last_skip = consider;
      console.warn("echo skip", consider, "chat", item.chat_id, "mid", item.message_id);
    }
    return;
  }

  const t0 = Date.now();
  const built = buildEchoPayload(item);
  if ("skip" in built) {
    pollStatus.last_error = `echo skipped: ${built.reason}`;
    pollStatus.last_echo_ms = Date.now() - t0;
    return;
  }

  await publishClean(token, item, built);
  pollStatus.last_echo_ms = Date.now() - t0;
}

async function bootBot() {
  await db.initDb();
  const token = botToken();
  const me = await tg.getMe(token);
  setBotIdentity(Number(me.id), me.username || "Ind_ProtectionBot", me.first_name || "TG Protection");
  await botFlow.registerBotCommands(token);
  // Master settings (30s cache). Demo keeps AI off unless flag enabled.
  try {
    const settings = await db.getAppSettings(true);
    pollStatus.ai_enabled = Boolean(settings.feature_ai_rewrite);
  } catch {
    pollStatus.ai_enabled = false;
  }
  pollStatus.ai_model = null;
  pollStatus.ai_reasoning = null;
  pollStatus.ai_rag = false;
  pollStatus.ai_moderation = false;
  try {
    const n = await db.sweepExpiredPlans();
    pollStatus.last_expiry_sweep = new Date().toISOString();
    pollStatus.expired_marked = n;
    lastSlowSyncAt = Date.now();
  } catch {
    /* optional */
  }
  try {
    await db.pruneExpiredTips();
  } catch {
    /* optional until channel_tips granted */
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
  let token = "";
  pollStatus.running = true;
  pollStatus.mode = "polling";
  pollStatus.last_error = null;

  // Boot must retry — transient "fetch failed" used to leave API up but poller dead
  while (!signal.aborted) {
    try {
      token = await bootBot();
      await tg.deleteWebhook(token, false);
      pollStatus.last_error = null;
      break;
    } catch (exc: any) {
      pollStatus.last_error = `boot: ${exc?.message || exc}`;
      console.warn("poller boot failed, retry in 3s", pollStatus.last_error);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  if (signal.aborted || !token) {
    pollStatus.running = false;
    return;
  }

  while (!signal.aborted) {
    try {
      token = botToken();
      const updates = await tg.getUpdates(token, offset, 25);
      for (const update of updates) {
        offset = Number(update.update_id) + 1;
      }
      // Tip clicks first / parallel — never wait behind channel echo (query timeout)
      const callbacks = updates.filter((u: any) => u.callback_query);
      const rest = updates.filter((u: any) => !u.callback_query);
      await mapPool(callbacks, 8, (u) => handleUpdate(token, u));
      for (const update of rest) {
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

/** Run async work with a concurrency cap. */
async function mapPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  if (!items.length) return;
  const n = Math.max(1, Math.min(limit, items.length));
  let i = 0;
  const workers = Array.from({ length: n }, async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx]);
    }
  });
  await Promise.all(workers);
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
