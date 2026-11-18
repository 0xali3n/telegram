import * as db from "./db.js";
import {
  formatPeriod,
  formatShortDate,
  remainingLabel,
  resolveExpiresAt,
  resolveStartedAt,
} from "./plan.js";
import { getPaymentQr, rememberQrFileId } from "./paymentQr.js";
import { getBotId, getBotUsername } from "./runtime.js";
import * as session from "./session.js";
import * as tg from "./tg.js";

type JsonObject = Record<string, any>;
type InlineButton = {
  text: string;
  callback_data?: string;
  url?: string;
  copy_text?: { text: string };
};
type ReplyMarkup = { inline_keyboard: InlineButton[][] };

const CHANNEL_RE = /(?:https?:\/\/)?t\.me\/([A-Za-z0-9_]+)|@([A-Za-z0-9_]+)/;

const BOT_COMMANDS = [
  { command: "start", description: "Open Ind Protection" },
  { command: "cancel", description: "Cancel current step" },
];

const CHANNEL_ADMIN_RIGHTS = [
  "change_info",
  "post_messages",
  "edit_messages",
  "delete_messages",
  "restrict_members",
  "invite_users",
  "pin_messages",
  "promote_members",
  "manage_video_chats",
  "manage_chat",
  "manage_topics",
  "post_stories",
  "edit_stories",
  "delete_stories",
  "manage_direct_messages",
].join("+");

/** Keep chat clean — delete previous bot UI messages per user. */
const uiMsgs = new Map<number, number[]>();

export async function registerBotCommands(token: string): Promise<void> {
  await tg.setMyCommands(token, BOT_COMMANDS);
}

function kb(rows: InlineButton[][]): ReplyMarkup {
  return { inline_keyboard: rows };
}

function addUrl(botUsername: string): string {
  return `https://t.me/${botUsername}?startchannel&admin=${CHANNEL_ADMIN_RIGHTS}`;
}

function plansKb(): ReplyMarkup {
  return kb(
    Object.entries(db.PLANS).map(([code, plan]) => [
      { text: `${plan.name}  ·  ${plan.price_label}`, callback_data: `plan:${code}` },
    ])
  );
}

function homeGuestKb(): ReplyMarkup {
  return kb([[{ text: "🛡 Get protection", callback_data: "flow:plans" }]]);
}

function homeMenuKb(current: Awaited<ReturnType<typeof state>>): ReplyMarkup {
  const rows: InlineButton[][] = [
    [
      { text: "Status", callback_data: "flow:home" },
      { text: "Profile", callback_data: "flow:profile" },
    ],
  ];

  if (current.sub) {
    const actions: InlineButton[] = [
      { text: "Buy / renew", callback_data: "flow:plans" },
    ];
    const max = current.channelSlots.max || 0;
    if (max > 0 && current.channelSlots.used < max) {
      actions.push({ text: "Add channel", callback_data: "flow:add_channel" });
    }
    rows.push(actions);
    if (max > 0 && current.channelSlots.used >= max) {
      rows.push([{ text: "Need more channels? Upgrade", callback_data: "flow:plans" }]);
    }
    return kb(rows);
  }

  if (current.user.plan_status === "expired") {
    rows.push([{ text: "Renew plan", callback_data: "flow:plans" }]);
    return kb(rows);
  }

  rows.push([{ text: "🛡 Get protection", callback_data: "flow:plans" }]);
  return kb(rows);
}

/** @deprecated use homeMenuKb — kept as alias for connect success screens */
function homeLiveKb(): ReplyMarkup {
  return kb([
    [
      { text: "Status", callback_data: "flow:home" },
      { text: "Profile", callback_data: "flow:profile" },
    ],
    [
      { text: "Buy / renew", callback_data: "flow:plans" },
      { text: "Add channel", callback_data: "flow:add_channel" },
    ],
  ]);
}

function channelPromptKb(): ReplyMarkup {
  return kb([
    [{ text: "Change plan", callback_data: "flow:plans" }],
    [{ text: "Home", callback_data: "flow:home" }],
  ]);
}

function paymentKb(address: string): ReplyMarkup {
  return kb([
    [{ text: "📋 Copy USDT address", copy_text: { text: address } }],
    [{ text: "✅ I’ve paid — notify team", callback_data: "paid:submit" }],
    [{ text: "Change plan", callback_data: "flow:plans" }],
  ]);
}

function connectKb(botUsername: string, showVerify = false): ReplyMarkup {
  const rows: InlineButton[][] = [[{ text: "➕ Add me to your channel", url: addUrl(botUsername) }]];
  if (showVerify) rows.push([{ text: "Check connection", callback_data: "verify:channel" }]);
  rows.push([{ text: "Home", callback_data: "flow:home" }]);
  return kb(rows);
}

function reviewKb(): ReplyMarkup {
  return kb([[{ text: "Home", callback_data: "flow:home" }]]);
}

function parseChannelUsername(text: string): string | null {
  const match = CHANNEL_RE.exec((text || "").trim());
  return (match?.[1] || match?.[2] || "").toLowerCase() || null;
}

function friendlyTgError(error: unknown): string {
  const raw = String(error);
  const low = raw.toLowerCase();
  if (low.includes("member list is inaccessible")) {
    return "Not an admin there yet. Tap Add me — leave all toggles ON.";
  }
  if (low.includes("chat not found")) return "Channel not found. Check @username.";
  if (low.includes("bot is not a member") || low.includes("not enough rights")) {
    return "I’m not in that channel, or rights are missing.";
  }
  return "Couldn’t verify yet. Add me again with all toggles ON.";
}

async function remember(chatId: number, messageId?: number | null) {
  if (messageId == null) return;
  const list = uiMsgs.get(chatId) || [];
  list.push(Number(messageId));
  uiMsgs.set(chatId, list.slice(-8));
}

function deleteUiSoon(token: string, chatId: number, ids: number[]) {
  // Don't block the next send on delete latency
  Promise.all(
    [...new Set(ids)].map(async (id) => {
      try {
        await tg.deleteMessage(token, chatId, id);
      } catch {
        /* already gone */
      }
    })
  ).catch(() => undefined);
}

function takeUiIds(chatId: number, alsoDelete?: number | null) {
  const ids = [...(uiMsgs.get(chatId) || [])];
  if (alsoDelete != null) ids.push(Number(alsoDelete));
  uiMsgs.set(chatId, []);
  return ids;
}

async function present(
  token: string,
  chatId: number,
  text: string,
  replyMarkup?: ReplyMarkup,
  opts: {
    replaceMessageId?: number | null;
    asPhoto?: boolean;
    photo?: string | Buffer;
  } = {}
) {
  // Prefer in-place edit for text UI — 1 Telegram call, no delete race (feels instant)
  if (!opts.asPhoto && opts.replaceMessageId) {
    try {
      const edited = await tg.editMessageText(token, chatId, opts.replaceMessageId, text, {
        reply_markup: replyMarkup,
        parse_mode: "HTML",
      });
      // Keep only this message in the UI stack
      uiMsgs.set(chatId, [opts.replaceMessageId]);
      return edited || { message_id: opts.replaceMessageId };
    } catch {
      // Fall through to send+cleanup if edit fails (e.g. message was a photo)
    }
  }

  const oldIds = takeUiIds(chatId, opts.replaceMessageId ?? null);

  let msg: any;
  if (opts.asPhoto && opts.photo != null) {
    msg = await tg.sendPhotoUpload(token, chatId, opts.photo, {
      caption: text,
      reply_markup: replyMarkup,
      parse_mode: "HTML",
    });
  } else {
    msg = await tg.sendMessage(token, chatId, text, {
      reply_markup: replyMarkup,
      parse_mode: "HTML",
    });
  }

  await remember(chatId, msg?.message_id);
  deleteUiSoon(token, chatId, oldIds);
  return msg;
}

async function state(telegramId: number) {
  // Warm RAM once; after that home/status/clicks never wait on Supabase
  await session.ensure(telegramId);
  return session.getBundle(telegramId);
}

function planStatusBlock(current: Awaited<ReturnType<typeof state>>): string {
  const plan = db.PLANS[current.selectedPlan || ""];
  const started = current.planStartedAt || resolveStartedAt(current.user);
  const expires = current.planExpiresAt || resolveExpiresAt(current.user);
  const slots = current.channelSlots;
  const lines: string[] = ["📋 <b>Your plan</b>"];

  if (!current.selectedPlan && current.user.plan_status === "none") {
    lines.push("No plan yet");
    return lines.join("\n");
  }

  const status = current.sub
    ? "🟢 Active"
    : current.user.plan_status === "expired"
      ? "🔴 Expired"
      : current.user.payment_status === "pending"
        ? "⏳ Payment pending"
        : `· ${current.user.plan_status || "none"}`;

  lines.push(`${plan?.name || current.selectedPlan || "Plan"} · ${status}`);
  if (started || expires) {
    lines.push(`${formatPeriod(started, expires)}`);
    lines.push(`⏱ ${remainingLabel(expires)}`);
  }
  if (slots.max) lines.push(`Channels ${slots.used}/${slots.max}`);

  const bits: string[] = [];
  for (const c of current.verified) bits.push(`@${c.username} ✓`);
  for (const c of current.pending) bits.push(`@${c.username} …`);
  for (const c of current.paused) bits.push(`@${c.username} ⏸`);
  if (bits.length) lines.push(bits.join(" · "));

  if (current.user.payment_status === "pending" && current.sub) {
    lines.push(`Renewal in review · ₹${current.user.payment_amount ?? "—"}`);
  }
  return lines.join("\n");
}

function introText(current: Awaited<ReturnType<typeof state>>): { text: string; markup: ReplyMarkup } {
  const brand = `<b>Ind Protection</b>\nYou draft → I publish a clean post with your tagline → draft removed.\nSports · news · analysis.`;
  const status = planStatusBlock(current);
  const menu = homeMenuKb(current);

  if (current.verified.length && current.sub) {
    return {
      text: `${brand}\n\n${status}\n\nPost a short draft in your channel — I handle the rest.`,
      markup: menu,
    };
  }

  if (current.paused.length && current.sub) {
    return {
      text: `${brand}\n\n${status}\n\n⏸ Automation paused. Ask support to resume.`,
      markup: menu,
    };
  }

  if (
    (current.user.payment_status === "pending" || current.flow === "await_review") &&
    !current.sub
  ) {
    const plan = db.PLANS[current.selectedPlan || ""];
    const ch = current.user.channel_username ? `@${current.user.channel_username}` : "your channel";
    return {
      text: `${brand}\n\n${status}\n\n⏳ <b>Payment under review</b>\n${ch} · ${plan?.name || "Plan"} · ₹${current.user.payment_amount || plan?.price_amount || "—"}\nWe’ll unlock as soon as USDT is confirmed.`,
      markup: reviewKb(),
    };
  }

  if (current.sub && current.pending.length) {
    return {
      text: `${brand}\n\n${status}\n\nConnect <b>@${current.pending[0].username}</b> — add me with all admin toggles ON.`,
      markup: connectKb(getBotUsername(), true),
    };
  }

  if (current.sub && !current.channels.length) {
    return {
      text: `${brand}\n\n${status}\n\nSend your channel:\n<code>@mychannel</code> or t.me link`,
      markup: channelPromptKb(),
    };
  }

  if (current.flow === "await_channel" || current.flow === "await_add_channel") {
    const plan = db.PLANS[current.selectedPlan || ""];
    return {
      text: `${brand}\n\n${status}\n\n📦 Send channel for <b>${plan?.name || "plan"}</b>:\n<code>@mychannel</code>`,
      markup: channelPromptKb(),
    };
  }

  if (current.flow === "await_payment") {
    const plan = db.PLANS[current.selectedPlan || ""];
    return {
      text: `${brand}\n\n${status}\n\n💳 Finish payment for <b>${plan?.name || "plan"}</b>.`,
      markup: kb([
        [{ text: "Open payment", callback_data: "flow:pay" }],
        [{ text: "Home", callback_data: "flow:home" }],
      ]),
    };
  }

  if (current.user.plan_status === "expired") {
    return {
      text: `${brand}\n\n${status}\n\nYour month ended. Renew to keep protection on.`,
      markup: kb([[{ text: "Renew plan", callback_data: "flow:plans" }]]),
    };
  }

  return {
    text: `${brand}\n\n${status}\n\nChoose a plan to protect your channel:`,
    markup: plansKb(),
  };
}

async function showHome(
  token: string,
  telegramId: number,
  replaceMessageId?: number | null
): Promise<void> {
  const current = await state(telegramId);
  const screen = introText(current);
  await present(token, telegramId, screen.text, screen.markup, { replaceMessageId });
}

async function showPlans(
  token: string,
  telegramId: number,
  replaceMessageId?: number | null
): Promise<void> {
  const current = await state(telegramId);
  const renew = Boolean(current.sub);
  const head = renew
    ? `<b>Buy / renew</b>\nEach plan is <b>30 days</b>. Renewing while active extends from your current end date.`
    : `<b>Choose your plan</b>\nEach plan is <b>30 days</b> from approval.`;
  await present(
    token,
    telegramId,
    `${head}\n\n${planStatusBlock(current)}\n\nTap a plan:`,
    kb([...plansKb().inline_keyboard, [{ text: "Home", callback_data: "flow:home" }]]),
    { replaceMessageId }
  );
}

async function showAddChannelPrompt(
  token: string,
  telegramId: number,
  replaceMessageId?: number | null
): Promise<void> {
  const current = await state(telegramId);
  if (!current.sub) {
    await showPlans(token, telegramId, replaceMessageId);
    return;
  }
  const max = current.channelSlots.max;
  if (max > 0 && current.channelSlots.used >= max) {
    await present(
      token,
      telegramId,
      `${planStatusBlock(current)}\n\nYou’re at <b>${current.channelSlots.used}/${max}</b> channels.\nUpgrade plan for more slots:`,
      plansKb(),
      { replaceMessageId }
    );
    return;
  }
  session.setFlow(telegramId, "await_add_channel");
  await present(
    token,
    telegramId,
    `${planStatusBlock(current)}\n\nSend the new channel:\n<code>@mychannel</code> or t.me link`,
    channelPromptKb(),
    { replaceMessageId }
  );
}

async function showProfile(
  token: string,
  telegramId: number,
  replaceMessageId?: number | null
): Promise<void> {
  const current = await state(telegramId);
  const body = session
    .profileSummary(telegramId)
    .split("\n")
    .map((line) => line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"))
    .join("\n");
  await present(token, telegramId, `${planStatusBlock(current)}\n\n${body}`, homeMenuKb(current), {
    replaceMessageId,
  });
}

async function showPayment(
  token: string,
  telegramId: number,
  replaceMessageId?: number | null
): Promise<void> {
  const current = await state(telegramId);
  const plan = db.PLANS[current.selectedPlan || ""];
  const channel =
    current.user.channel_username ||
    current.pending[0]?.username ||
    current.channels[0]?.username;
  if (!plan) {
    await showPlans(token, telegramId, replaceMessageId);
    return;
  }
  if (!channel && !current.sub) {
    session.setFlow(telegramId, "await_channel", plan.code);
    await present(
      token,
      telegramId,
      `Send your channel first:\n<code>@mychannel</code>`,
      channelPromptKb(),
      { replaceMessageId }
    );
    return;
  }

  const pay = await db.getPaymentSettings();
  const address = pay.trc20_address;
  const network = pay.network_label;
  const renew = Boolean(current.sub);
  const caption = [
    renew ? `<b>Renewal payment</b>` : `<b>Payment locked</b>`,
    `${channel ? `@${channel}  ·  ` : ""}${plan.name}  ·  <b>₹${plan.price_amount}</b>  ·  30 days`,
    renew && current.planExpiresAt
      ? `Current end: ${formatShortDate(current.planExpiresAt)} → extends +30 days after approval`
      : `Period starts when payment is approved`,
    ``,
    `Send <b>${network}</b> (amount matching ₹${plan.price_amount}) to:`,
    `<code>${address}</code>`,
    ``,
    `1. Scan QR or copy address`,
    `2. Pay from your wallet`,
    `3. Tap <b>I’ve paid</b> — our team confirms`,
  ].join("\n");

  try {
    const qr = await getPaymentQr(address);
    const photo = qr.kind === "file_id" ? qr.fileId : qr.buffer;
    const msg = await present(token, telegramId, caption, paymentKb(address), {
      replaceMessageId,
      asPhoto: true,
      photo,
    });
    const fileId = tg.photoFileId(msg);
    if (fileId) rememberQrFileId(address, fileId);
  } catch {
    await present(token, telegramId, caption, paymentKb(address), { replaceMessageId });
  }
}

async function showConnect(
  token: string,
  telegramId: number,
  botUsername: string,
  replaceMessageId?: number | null
): Promise<void> {
  const current = await state(telegramId);
  if (!current.sub) {
    await showHome(token, telegramId, replaceMessageId);
    return;
  }
  const username = current.pending[0]?.username || current.user.channel_username;
  await present(
    token,
    telegramId,
    `<b>Last step</b>\nAdd me to ${username ? `@${username}` : "your channel"} with <b>all admin toggles ON</b>.\nI’ll connect automatically.`,
    connectKb(botUsername, true),
    { replaceMessageId }
  );
}

function rightsOk(member: JsonObject): [boolean, boolean, string] {
  const status = String(member.status || "");
  return [
    Boolean(member.can_post_messages) || status === "creator",
    Boolean(member.can_delete_messages) || status === "creator",
    status,
  ];
}

async function verifyLatestChannel(
  token: string,
  telegramId: number,
  botUsername: string,
  options: {
    preferUsername?: string | null;
    preferChatId?: number | null;
    preferTitle?: string | null;
  } = {}
): Promise<boolean> {
  await session.ensure(telegramId);
  const channels = session.getBundle(telegramId).channels;
  let target =
    channels.find((channel) => channel.status === "pending") ||
    channels.find((channel) => channel.status !== "verified" && channel.status !== "paused") ||
    channels[0];

  if (options.preferUsername) {
    const preferred = options.preferUsername.toLowerCase();
    target =
      channels.find((channel) => String(channel.username || "").toLowerCase() === preferred) ||
      target;
  }
  if (!target && options.preferUsername) {
    target = { username: options.preferUsername.replace(/^@/, "").toLowerCase() };
  }
  if (!target) {
    await present(token, telegramId, "No channel on file yet.", homeGuestKb());
    return false;
  }

  let username = String(target.username || options.preferUsername || "")
    .replace(/^@/, "")
    .toLowerCase();
  let chatId: number | null = options.preferChatId || target.chat_id || null;
  let title: string | null = options.preferTitle || target.title || null;

  try {
    const chat = await tg.getChat(token, chatId || `@${username}`);
    chatId = Number(chat.id);
    title = chat.title || title;
    username = String(chat.username || username || "").toLowerCase();
  } catch (error) {
    await present(token, telegramId, friendlyTgError(error), connectKb(botUsername, true));
    return false;
  }

  let botId = getBotId();
  if (botId == null) {
    const me = await tg.getMe(token);
    botId = Number(me.id);
  }

  let member: JsonObject;
  try {
    member = await tg.getChatMember(token, Number(chatId), botId);
  } catch (error) {
    await present(token, telegramId, friendlyTgError(error), connectKb(botUsername, true));
    return false;
  }

  const [canPost, canDelete, status] = rightsOk(member);
  if (status !== "administrator" && status !== "creator") {
    await present(
      token,
      telegramId,
      `Need admin on @${username}. Tap Add me — all toggles ON.`,
      connectKb(botUsername, true)
    );
    return false;
  }
  if (!canPost || !canDelete) {
    await present(
      token,
      telegramId,
      `Need Post + Delete on @${username}. Fix rights, then Check connection.`,
      connectKb(botUsername, true)
    );
    return false;
  }

  if (!channels.some((channel) => String(channel.username || "").toLowerCase() === username)) {
    await session.addChannel(telegramId, username);
  }
  await session.markChannelVerified(telegramId, username, Number(chatId), title);
  await present(
    token,
    telegramId,
    `✅ <b>@${username}</b> connected\nAutomation is ON — post a short draft in the channel.`,
    homeLiveKb()
  );
  return true;
}

/** Notify customer after operator approves payment. */
export async function notifyPaymentApproved(
  token: string,
  telegramId: number,
  botUsername: string
): Promise<void> {
  await session.refresh(telegramId);
  const current = await state(telegramId);
  const plan = db.PLANS[current.selectedPlan || ""];
  const period = formatPeriod(current.planStartedAt, current.planExpiresAt);
  const left = remainingLabel(current.planExpiresAt);
  const needsConnect = current.pending.length > 0 || !current.channels.length;
  await present(
    token,
    telegramId,
    `✅ <b>Payment confirmed</b>\n${plan?.name || "Plan"} · Active\n${period}\n⏱ ${left}\n\n${
      needsConnect
        ? "Add me to your channel with all admin toggles ON."
        : "You’re set — post a short draft in your channel."
    }`,
    needsConnect ? connectKb(botUsername, true) : homeMenuKb(current)
  );
}

export async function handlePrivateMessage(
  token: string,
  message: JsonObject,
  botUsername: string
): Promise<void> {
  const chat = message.chat || {};
  if (chat.type !== "private") return;

  const user = message.from || {};
  const telegramId = Number(user.id);
  const text = String(message.text || "").trim();
  const userMsgId = message.message_id ? Number(message.message_id) : null;
  // First message: one Supabase load. Later messages: RAM only.
  const row = await session.ensure(telegramId, {
    username: user.username,
    firstName: user.first_name,
  });

  const command = text.startsWith("/")
    ? text.split(/\s+/, 1)[0].toLowerCase().split("@", 1)[0]
    : "";

  if (command === "/cancel") {
    session.setFlow(telegramId, "idle");
    await showHome(token, telegramId);
    return;
  }

  if (command === "/start" || command === "/home") {
    await showHome(token, telegramId);
    return;
  }

  const flow = row?.flow_state || "idle";

  // Mid-flow: collecting channel (first buy or add-channel)
  if (flow === "await_channel" || flow === "await_add_channel") {
    const username = parseChannelUsername(text);
    if (!username) {
      await present(
        token,
        telegramId,
        "Send a channel as <code>@name</code> or t.me link.\nOr /cancel",
        channelPromptKb()
      );
      return;
    }

    const planCode = row?.selected_plan;
    const plan = db.PLANS[planCode || ""];
    if (!plan) {
      await showPlans(token, telegramId);
      return;
    }

    const bundle = session.getBundle(telegramId);
    const channels = bundle.channels;
    const used = channels.filter((c) => c.status === "verified" || c.status === "pending").length;
    if (used >= plan.max_channels && !channels.some((c) => c.username === username)) {
      await present(
        token,
        telegramId,
        `This plan allows ${plan.max_channels} channel(s). Upgrade:`,
        plansKb()
      );
      return;
    }

    await session.addChannel(telegramId, username);

    if (userMsgId) {
      try {
        await tg.deleteMessage(token, telegramId, userMsgId);
      } catch {
        /* ignore */
      }
    }

    if (flow === "await_add_channel" && bundle.sub) {
      session.setFlow(telegramId, "idle");
      await present(
        token,
        telegramId,
        `➕ <b>@${username}</b> added\nConnect me with all admin toggles ON.`,
        connectKb(botUsername, true)
      );
      return;
    }

    session.createSubscription(telegramId, planCode!);
    session.setFlow(telegramId, "await_payment");
    await showPayment(token, telegramId);
    return;
  }

  // Any other message → status home (plan + days left + actions)
  await showHome(token, telegramId);
}

export async function handleCallback(
  token: string,
  callback: JsonObject,
  botUsername: string
): Promise<void> {
  const data = String(callback.data || "").trim();
  const callbackId = String(callback.id);
  const user = callback.from || {};
  const telegramId = Number(user.id);
  const msgId = callback.message?.message_id ? Number(callback.message.message_id) : null;

  // Answer immediately so the spinner stops — never wait on Supabase first
  const ack = (text?: string, alert = false) =>
    tg.answerCallbackQuery(token, callbackId, text, alert).catch(() => undefined);

  // Warm session if needed (free when already in RAM); profile touch is write-behind
  const warm = session.ensure(telegramId, {
    username: user.username,
    firstName: user.first_name,
  });

  if (data === "flow:home" || data === "menu:home") {
    await ack();
    await warm;
    await showHome(token, telegramId, msgId);
    return;
  }
  if (data === "flow:plans" || data === "menu:plans" || data === "flow:get") {
    await ack();
    await warm;
    await showPlans(token, telegramId, msgId);
    return;
  }
  if (data === "flow:profile" || data === "menu:profile") {
    await ack();
    await warm;
    await showProfile(token, telegramId, msgId);
    return;
  }
  if (data === "flow:add_channel") {
    await ack();
    await warm;
    await showAddChannelPrompt(token, telegramId, msgId);
    return;
  }
  if (data === "flow:pay") {
    await ack();
    await warm;
    await showPayment(token, telegramId, msgId);
    return;
  }
  if (data === "flow:connect" || data === "menu:connect") {
    await ack();
    await warm;
    await showConnect(token, telegramId, botUsername, msgId);
    return;
  }

  if (data.startsWith("plan:")) {
    const planCode = data.split(":", 2)[1];
    const plan = db.PLANS[planCode];
    if (!plan) {
      await ack("Unknown plan", true);
      await showPlans(token, telegramId, msgId);
      return;
    }
    await ack(plan.name);
    await warm;
    const current = session.getBundle(telegramId);

    // Already active with a channel → renew/change plan goes straight to payment
    if (current.sub && current.channels.length) {
      session.createSubscription(telegramId, planCode);
      session.setFlow(telegramId, "await_payment", planCode);
      await showPayment(token, telegramId, msgId);
      return;
    }

    session.setFlow(telegramId, "await_channel", planCode);
    await present(
      token,
      telegramId,
      `✨ <b>${plan.name}</b>\n${plan.price_label} · 30 days\n\nSend your channel link now:\n<code>@mychannel</code>\nor t.me/yourchannel`,
      channelPromptKb(),
      { replaceMessageId: msgId }
    );
    return;
  }

  if (data === "paid:submit" || data === "paid:confirm") {
    await ack("Sent to our team");
    await warm;
    const userRow = await session.markPaymentSubmitted(telegramId);
    if (!userRow) {
      await showPlans(token, telegramId, msgId);
      return;
    }
    const plan = db.PLANS[userRow.selected_plan || ""];
    await present(
      token,
      telegramId,
      `⏳ <b>Payment submitted</b>\n${plan?.name || "Plan"} · ₹${userRow.payment_amount || plan?.price_amount || "—"}\n\nOur team will verify the USDT transfer and unlock your account.\nYou’ll get a message here when it’s approved.`,
      reviewKb(),
      { replaceMessageId: msgId }
    );
    return;
  }

  if (data === "verify:channel") {
    await ack("Checking…");
    deleteUiSoon(token, telegramId, takeUiIds(telegramId, msgId));
    await verifyLatestChannel(token, telegramId, botUsername);
    return;
  }

  await ack();
}

export async function handleMyChatMember(
  token: string,
  update: JsonObject,
  botId: number
): Promise<JsonObject> {
  const myChatMember = update.my_chat_member || {};
  const chat = myChatMember.chat || {};
  if (chat.type !== "channel") return { action: "ignored", reason: "not_channel" };

  const newMember = myChatMember.new_chat_member || {};
  const newUser = newMember.user || {};
  if (Number(newUser.id || 0) !== Number(botId)) {
    return { action: "ignored", reason: "not_about_bot" };
  }

  const status = newMember.status;
  if (status === "left" || status === "kicked") return { action: "ignored", reason: status };
  if (!["administrator", "member", "restricted"].includes(status)) {
    return { action: "ignored", reason: `status:${status}` };
  }

  const chatId = Number(chat.id);
  const username = chat.username as string | undefined;
  const title = chat.title || username || String(chatId);
  const botUsername = getBotUsername();

  if (await db.isChannelAllowed(chatId, username)) {
    const adder = myChatMember.from || {};
    const adderId = adder.id;
    if (adderId && status === "administrator") {
      const canPost = Boolean(newMember.can_post_messages);
      const canDelete = Boolean(newMember.can_delete_messages);
      if (canPost && canDelete) {
        await verifyLatestChannel(token, Number(adderId), botUsername, {
          preferUsername: username,
          preferChatId: chatId,
          preferTitle: title,
        });
      } else {
        try {
          await present(
            token,
            Number(adderId),
            `Added to ${username ? `@${username}` : title}, but Post/Delete is off. Turn them ON, then Check connection.`,
            connectKb(botUsername, true)
          );
        } catch {
          /* no DM yet */
        }
      }
    }
    return { action: "allowed", chat_id: chatId, username, title };
  }

  let left = false;
  let leaveError: string | null = null;
  try {
    await tg.leaveChat(token, chatId);
    left = true;
  } catch (error) {
    leaveError = String(error);
  }

  const adderId = myChatMember.from?.id;
  if (adderId) {
    try {
      await present(
        token,
        Number(adderId),
        `Left ${username ? `@${username}` : title} — no active approved plan.\nTap below to get protection.`,
        homeGuestKb()
      );
    } catch {
      /* no DM yet */
    }
  }
  return {
    action: "left_unauthorized",
    chat_id: chatId,
    username,
    title,
    left,
    leave_error: leaveError,
  };
}
