import * as db from "./db.js";
import { getBotId } from "./runtime.js";
import * as tg from "./tg.js";

type JsonObject = Record<string, any>;
type InlineButton = { text: string; callback_data?: string; url?: string };
type ReplyMarkup = { inline_keyboard: InlineButton[][] } | { remove_keyboard: true };

const CHANNEL_RE = /(?:https?:\/\/)?t\.me\/([A-Za-z0-9_]+)|@([A-Za-z0-9_]+)/;

const BOT_COMMANDS = [
  { command: "start", description: "Home" },
  { command: "menu", description: "All options" },
  { command: "plans", description: "Plans & pricing" },
  { command: "connect", description: "Connect channel" },
  { command: "status", description: "Automation status" },
  { command: "profile", description: "Your account" },
  { command: "help", description: "How it works" },
  { command: "support", description: "Get help" },
  { command: "cancel", description: "Cancel setup" },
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

export async function registerBotCommands(token: string): Promise<void> {
  await tg.setMyCommands(token, BOT_COMMANDS);
}

function kb(rows: InlineButton[][]): ReplyMarkup {
  return { inline_keyboard: rows };
}

function removeKeyboard(): ReplyMarkup {
  return { remove_keyboard: true };
}

function addUrl(botUsername: string): string {
  return `https://t.me/${botUsername}?startchannel&admin=${CHANNEL_ADMIN_RIGHTS}`;
}

function plansKb(): ReplyMarkup {
  return kb(
    Object.entries(db.PLANS).map(([code, plan]) => [
      { text: `${plan.name} · ${plan.price_label}`, callback_data: `plan:${code}` },
    ])
  );
}

function paymentKb(): ReplyMarkup {
  return kb([
    [{ text: "✅ I've paid", callback_data: "paid:confirm" }],
    [{ text: "← Plans", callback_data: "menu:plans" }],
  ]);
}

function connectKb(botUsername: string, showVerify = false): ReplyMarkup {
  const rows: InlineButton[][] = [[{ text: "➕ Add me to channel", url: addUrl(botUsername) }]];
  if (showVerify) rows.push([{ text: "Retry verify", callback_data: "verify:channel" }]);
  return kb(rows);
}

function doneKb(): ReplyMarkup {
  return kb([
    [
      { text: "Status", callback_data: "menu:status" },
      { text: "Profile", callback_data: "menu:profile" },
    ],
  ]);
}

function menuKb(): ReplyMarkup {
  return kb([
    [
      { text: "Home", callback_data: "menu:home" },
      { text: "Status", callback_data: "menu:status" },
    ],
    [
      { text: "Plans", callback_data: "menu:plans" },
      { text: "Connect channel", callback_data: "menu:connect" },
    ],
    [
      { text: "Profile", callback_data: "menu:profile" },
      { text: "Add channel", callback_data: "menu:add_channel" },
    ],
    [
      { text: "Help", callback_data: "menu:help" },
      { text: "Support", callback_data: "menu:support" },
    ],
  ]);
}

function friendlyTgError(error: unknown): string {
  const raw = String(error);
  const low = raw.toLowerCase();
  if (low.includes("member list is inaccessible")) {
    return "Not an admin there yet. Tap Add me → leave all toggles ON.";
  }
  if (low.includes("chat not found")) {
    return "Channel not found. Check @username and try again.";
  }
  if (low.includes("bot is not a member") || low.includes("not enough rights")) {
    return "I'm not in that channel, or rights are missing.";
  }
  if (low.includes("error_code") || raw.includes("Telegram HTTP") || raw.trim().startsWith("{")) {
    return "Couldn't check rights. Add me again with all toggles ON.";
  }
  return "Something went wrong. Tap Add me again.";
}

function parseChannelUsername(text: string): string | null {
  const match = CHANNEL_RE.exec((text || "").trim());
  return (match?.[1] || match?.[2] || "").toLowerCase() || null;
}

async function state(telegramId: number) {
  const bundle = await db.getUserBundle(telegramId);
  return {
    sub: bundle.sub,
    channels: bundle.channels,
    verified: bundle.verified,
    pending: bundle.pending,
    flow: bundle.flow,
    selectedPlan: bundle.selectedPlan,
    user: bundle.user || {},
  };
}

async function send(
  token: string,
  chatId: number,
  text: string,
  replyMarkup?: ReplyMarkup,
  html = true
): Promise<void> {
  await tg.sendMessage(token, chatId, text, {
    reply_markup: replyMarkup,
    parse_mode: html ? "HTML" : undefined,
  });
}

async function showHome(
  token: string,
  telegramId: number,
  botUsername: string,
  clearReplyKeyboard = false
): Promise<void> {
  const current = await state(telegramId);

  const out = async (text: string, replyMarkup?: ReplyMarkup): Promise<void> => {
    if (clearReplyKeyboard) {
      await tg.sendMessage(token, telegramId, text, {
        reply_markup: removeKeyboard(),
        parse_mode: "HTML",
      });
      if (replyMarkup) {
        await tg.sendMessage(token, telegramId, "↓", { reply_markup: replyMarkup });
      }
      return;
    }
    await send(token, telegramId, text, replyMarkup);
  };

  if (current.verified.length && current.sub) {
    const names = current.verified
      .slice(0, 3)
      .map((channel) => `@${channel.username}`)
      .join(", ");
    await out(
      `<b>Ind Protection</b> 🟢\nLive on ${names}\nPost a short draft in the channel — I handle the rest.`,
      doneKb()
    );
    return;
  }

  if (current.sub && current.pending.length) {
    const username = current.pending[0].username;
    await out(
      `<b>Connect @${username}</b>\nTap below → leave <b>all</b> admin toggles ON.\nI’ll finish automatically.`,
      connectKb(botUsername)
    );
    return;
  }

  if (current.sub && !current.channels.length) {
    await out("<b>Send your channel</b>\n<code>@mychannel</code> or t.me link");
    return;
  }

  if (current.flow === "await_payment") {
    const plan = db.PLANS[current.selectedPlan || ""];
    await out(
      `<b>${plan?.name || "Plan"}</b> · ${plan?.price_label || ""}\nPay, then tap I’ve paid.`,
      paymentKb()
    );
    return;
  }

  if (current.flow === "await_channel") {
    const plan = db.PLANS[current.selectedPlan || ""];
    await out(
      `<b>${plan?.name || "Plan"}</b>\nSend channel: <code>@mychannel</code>`,
      kb([[{ text: "← Plans", callback_data: "menu:plans" }]])
    );
    return;
  }

  await out(
    "<b>Ind Protection</b>\nDraft in channel → clean post + tagline → draft removed.\n\nPick a plan:",
    plansKb()
  );
}

async function showMenu(token: string, telegramId: number): Promise<void> {
  await send(
    token,
    telegramId,
    "<b>Menu</b>\nPick an option below.",
    menuKb()
  );
}

async function showPlans(token: string, telegramId: number): Promise<void> {
  await send(
    token,
    telegramId,
    "<b>Plans</b>\nSports / news / analysis only — no betting funnels.\nChoose one:",
    plansKb()
  );
}

async function showProfile(token: string, telegramId: number): Promise<void> {
  await send(token, telegramId, await db.profileSummary(telegramId), doneKb(), false);
}

async function showStatus(
  token: string,
  telegramId: number,
  botUsername: string
): Promise<void> {
  const current = await state(telegramId);
  let automation = "🔴 OFF";
  if (current.verified.length && current.sub) automation = "🟢 ON";
  else if (current.sub && current.pending.length) automation = "🟡 Add me to channel";
  else if (current.sub) automation = "🟡 Need channel";

  const plan = current.sub ? db.PLANS[current.sub.plan_code]?.name || "—" : "—";
  const lines = [`<b>Status</b> ${automation}`, `Plan: ${plan}`];
  for (const channel of current.verified) lines.push(`• @${channel.username} live`);
  for (const channel of current.pending) lines.push(`• @${channel.username} pending`);
  if (!current.channels.length) lines.push("• no channels yet");

  if (current.pending.length && current.sub) {
    await send(token, telegramId, lines.join("\n"), connectKb(botUsername, true));
    return;
  }
  await send(token, telegramId, lines.join("\n"), doneKb());
}

async function showConnect(
  token: string,
  telegramId: number,
  botUsername: string
): Promise<void> {
  const current = await state(telegramId);
  if (!current.sub) {
    await send(
      token,
      telegramId,
      "No active plan yet. Pick a plan first, then connect your channel.",
      plansKb()
    );
    return;
  }
  if (current.pending.length) {
    const username = current.pending[0].username;
    await send(
      token,
      telegramId,
      `<b>Connect @${username}</b>\nTap below → leave <b>all</b> admin toggles ON.\nI’ll finish automatically.`,
      connectKb(botUsername, true)
    );
    return;
  }
  if (current.verified.length) {
    await send(
      token,
      telegramId,
      `<b>Already live</b> on ${current.verified.map((c) => `@${c.username}`).join(", ")}.\nUse Add channel to link another.`,
      doneKb()
    );
    return;
  }
  await send(
    token,
    telegramId,
    "<b>Send your channel</b>\n<code>@mychannel</code> or t.me link",
    kb([[{ text: "← Menu", callback_data: "menu:open" }]])
  );
  await db.setFlow(telegramId, "await_channel", current.selectedPlan);
}

async function showAddChannel(token: string, telegramId: number): Promise<void> {
  const current = await state(telegramId);
  if (!current.sub) {
    await send(token, telegramId, "Activate a plan before adding channels.", plansKb());
    return;
  }
  const plan = db.PLANS[current.sub.plan_code || ""] || db.PLANS[current.selectedPlan || ""];
  const max = plan?.max_channels || 1;
  const used = current.channels.filter((c) => c.status !== "revoked").length;
  if (used >= max) {
    await send(
      token,
      telegramId,
      `<b>Channel limit</b>\nPlan allows ${max}. Upgrade for more.`,
      plansKb()
    );
    return;
  }
  await db.setFlow(telegramId, "await_channel", current.selectedPlan);
  await send(
    token,
    telegramId,
    `<b>Add channel</b> (${used}/${max})\nSend <code>@mychannel</code> or t.me link`,
    kb([[{ text: "← Menu", callback_data: "menu:open" }]])
  );
}

async function showHelp(token: string, telegramId: number): Promise<void> {
  await send(
    token,
    telegramId,
    "<b>How it works</b>\n1. Pick a plan → send @channel\n2. Confirm payment (I’ve paid)\n3. Add me with all admin toggles ON — auto-connects\n4. Post a short draft in the channel — I rewrite + remove the draft\n\nCommands: /start /menu /status /profile /cancel",
    menuKb()
  );
}

async function showSupport(token: string, telegramId: number): Promise<void> {
  await send(
    token,
    telegramId,
    "<b>Support</b>\n• Re-add me with every toggle ON\n• Use Retry verify after fixing rights\n• Message the operator with your @username + channel\n\nSports / news / analysis only — no betting.",
    menuKb()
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
  await db.upsertUser(telegramId, user.username, user.first_name);
  const row = await db.getUser(telegramId);

  let command = text.startsWith("/") ? text.split(/\s+/, 1)[0].toLowerCase().split("@", 1)[0] : text;
  const legacy: Record<string, string> = {
    "🏠 Home": "/home",
    "📦 Plans": "/plans",
    "👤 Profile": "/profile",
    "📊 Status": "/status",
    "❓ Help": "/help",
    "💬 Support": "/support",
    "❌ Cancel": "/cancel",
  };
  if (legacy[text]) command = legacy[text];

  if (command === "/start" || command === "/home") {
    await showHome(token, telegramId, botUsername, command === "/start");
    return;
  }
  if (command === "/menu") {
    await showMenu(token, telegramId);
    return;
  }
  if (command === "/plans") {
    await showPlans(token, telegramId);
    return;
  }
  if (command === "/profile") {
    await showProfile(token, telegramId);
    return;
  }
  if (command === "/status") {
    await showStatus(token, telegramId, botUsername);
    return;
  }
  if (command === "/help") {
    await showHelp(token, telegramId);
    return;
  }
  if (command === "/support") {
    await showSupport(token, telegramId);
    return;
  }
  if (command === "/connect") {
    await showConnect(token, telegramId, botUsername);
    return;
  }
  if (command === "/cancel") {
    await db.setFlow(telegramId, "idle");
    await send(token, telegramId, "Cancelled.", undefined, false);
    await showHome(token, telegramId, botUsername);
    return;
  }
  if (command === "/setup") {
    await showHome(token, telegramId, botUsername);
    return;
  }

  if (row?.flow_state === "await_channel") {
    const username = parseChannelUsername(text);
    if (!username) {
      await send(token, telegramId, "Send <code>@channel</code> or a t.me link.\n/cancel to stop.");
      return;
    }

    const planCode = row.selected_plan;
    const plan = db.PLANS[planCode || ""];
    if (!plan) {
      await showPlans(token, telegramId);
      return;
    }

    const channels = await db.listChannels(telegramId);
    const verifiedCount = channels.filter((channel) => channel.status === "verified").length;
    if (verifiedCount >= plan.max_channels) {
      await send(
        token,
        telegramId,
        `Plan allows ${plan.max_channels} channel(s). Upgrade:`,
        plansKb()
      );
      return;
    }

    await db.addChannel(telegramId, username);
    await db.createSubscription(telegramId, planCode);
    await db.setFlow(telegramId, "await_payment");
    await send(
      token,
      telegramId,
      `<b>@${username}</b> · ${plan.name} · ${plan.price_label}\nPay, then tap I’ve paid.`,
      paymentKb()
    );
    return;
  }

  const current = await state(telegramId);
  if (current.sub && current.pending.length) {
    await send(
      token,
      telegramId,
      `Connect @${current.pending[0].username} — one tap:`,
      connectKb(botUsername)
    );
    return;
  }
  if (current.flow === "await_payment") {
    await send(token, telegramId, "Tap I’ve paid when ready.", paymentKb());
    return;
  }
  await send(token, telegramId, "Send /start", undefined, false);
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

  await db.upsertUser(telegramId, user.username, user.first_name);

  if (data === "menu:open") {
    await tg.answerCallbackQuery(token, callbackId);
    await showMenu(token, telegramId);
    return;
  }
  if (data === "menu:home" || data === "menu:cancel") {
    if (data === "menu:cancel") await db.setFlow(telegramId, "idle");
    await tg.answerCallbackQuery(token, callbackId);
    await showHome(token, telegramId, botUsername);
    return;
  }

  if (data === "menu:plans") {
    await tg.answerCallbackQuery(token, callbackId);
    await showPlans(token, telegramId);
    return;
  }
  if (data === "menu:profile") {
    await tg.answerCallbackQuery(token, callbackId);
    await showProfile(token, telegramId);
    return;
  }
  if (data === "menu:status") {
    await tg.answerCallbackQuery(token, callbackId);
    await showStatus(token, telegramId, botUsername);
    return;
  }
  if (data === "menu:help") {
    await tg.answerCallbackQuery(token, callbackId);
    await showHelp(token, telegramId);
    return;
  }
  if (data === "menu:support") {
    await tg.answerCallbackQuery(token, callbackId);
    await showSupport(token, telegramId);
    return;
  }
  if (data === "menu:connect" || data === "menu:setup") {
    await tg.answerCallbackQuery(token, callbackId);
    await showConnect(token, telegramId, botUsername);
    return;
  }
  if (data === "menu:add_channel") {
    await tg.answerCallbackQuery(token, callbackId);
    await showAddChannel(token, telegramId);
    return;
  }

  if (data.startsWith("plan:")) {
    const planCode = data.split(":", 2)[1];
    const plan = db.PLANS[planCode];
    await tg.answerCallbackQuery(token, callbackId, plan?.name);
    if (!plan) {
      await showPlans(token, telegramId);
      return;
    }
    await db.setFlow(telegramId, "await_channel", planCode);
    await send(
      token,
      telegramId,
      `<b>${plan.name}</b> · ${plan.price_label}\nSend your channel:\n<code>@mychannel</code>`,
      kb([[{ text: "← Plans", callback_data: "menu:plans" }]])
    );
    return;
  }

  if (data === "paid:confirm") {
    const sub = await db.markSubscriptionPaid(telegramId);
    await db.setFlow(telegramId, "await_verify");
    if (!sub) {
      await tg.answerCallbackQuery(token, callbackId, "Pick a plan first");
      await showPlans(token, telegramId);
      return;
    }
    await tg.answerCallbackQuery(token, callbackId, "Payment noted");
    const plan = db.PLANS[sub.plan_code];
    await send(
      token,
      telegramId,
      `Paid · <b>${plan?.name || sub.plan_code}</b>\nLast step — add me (all toggles ON). I’ll connect automatically.`,
      connectKb(botUsername)
    );
    return;
  }

  if (data === "verify:channel") {
    await tg.answerCallbackQuery(token, callbackId, "Checking…");
    await verifyLatestChannel(token, telegramId, botUsername);
    return;
  }
  await tg.answerCallbackQuery(token, callbackId);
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
  const channels = await db.listChannels(telegramId);
  let target =
    channels.find((channel) => channel.status === "pending") ||
    channels.find((channel) => channel.status !== "verified") ||
    channels[0];

  if (options.preferUsername) {
    const preferred = options.preferUsername.toLowerCase();
    target =
      channels.find((channel) => String(channel.username || "").toLowerCase() === preferred) || target;
  }
  if (!target && options.preferUsername) {
    target = { username: options.preferUsername.replace(/^@/, "").toLowerCase() };
  }
  if (!target) {
    await send(token, telegramId, "No channel on file. Pick a plan first.", plansKb());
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
    await send(
      token,
      telegramId,
      friendlyTgError(error),
      connectKb(botUsername, true)
    );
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
    await send(
      token,
      telegramId,
      friendlyTgError(error),
      connectKb(botUsername, true)
    );
    return false;
  }

  const [canPost, canDelete, status] = rightsOk(member);
  if (status !== "administrator" && status !== "creator") {
    await send(
      token,
      telegramId,
      `Need admin on @${username}. Tap Add me — all toggles ON.`,
      connectKb(botUsername, true)
    );
    return false;
  }
  if (!canPost || !canDelete) {
    await send(
      token,
      telegramId,
      `Need Post + Delete on @${username}. Fix rights, then Retry verify.`,
      connectKb(botUsername, true)
    );
    return false;
  }

  if (!channels.some((channel) => String(channel.username || "").toLowerCase() === username)) {
    await db.addChannel(telegramId, username);
  }
  await db.markChannelVerified(telegramId, username, Number(chatId), title);
  await db.setFlow(telegramId, "idle");
  await send(
    token,
    telegramId,
    `✅ <b>@${username}</b> connected\nAutomation ON — post a short draft in the channel.`,
    doneKb()
  );
  return true;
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
  const me = await tg.getMe(token);
  const botUsername = me.username || "Ind_ProtectionBot";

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
          await send(
            token,
            Number(adderId),
            `Added to ${username ? `@${username}` : title}, but Post/Delete is off. Turn them ON, then Retry verify.`,
            connectKb(botUsername, true),
            false
          );
        } catch {
          // The user may have never opened a private chat with the bot.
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
      await send(
        token,
        Number(adderId),
        `Left ${username ? `@${username}` : title} — no active plan.\n/start to subscribe.`,
        undefined,
        false
      );
    } catch {
      // The user may have never opened a private chat with the bot.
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
