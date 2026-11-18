import { botToken, echoEnabled, echoMarker, echoSuffix } from "./config.js";

async function apiCall(token: string, method: string, payload: Record<string, unknown> = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!res.ok || !body.ok) {
    throw new Error(`Telegram ${method}: ${body.description || res.status}`);
  }
  return body.result as any;
}

export { botToken, echoEnabled, echoMarker, echoSuffix };

export async function getMe(token: string) {
  return apiCall(token, "getMe");
}

export async function sendMessage(
  token: string,
  chatId: string | number,
  text: string,
  opts: { reply_markup?: unknown; parse_mode?: string } = {}
) {
  const t = text.trim();
  if (!t) throw new Error("text is empty");
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text: t,
    disable_web_page_preview: true,
  };
  if (opts.reply_markup) payload.reply_markup = opts.reply_markup;
  if (opts.parse_mode) payload.parse_mode = opts.parse_mode;
  return apiCall(token, "sendMessage", payload);
}

export async function editMessageText(
  token: string,
  chatId: string | number,
  messageId: number,
  text: string,
  opts: { reply_markup?: unknown; parse_mode?: string } = {}
) {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    message_id: messageId,
    text: text.trim(),
    disable_web_page_preview: true,
  };
  if (opts.reply_markup) payload.reply_markup = opts.reply_markup;
  if (opts.parse_mode) payload.parse_mode = opts.parse_mode;
  return apiCall(token, "editMessageText", payload);
}

export async function sendPhoto(
  token: string,
  chatId: string | number,
  photo: string,
  opts: { caption?: string; reply_markup?: unknown; parse_mode?: string } = {}
) {
  const payload: Record<string, unknown> = { chat_id: chatId, photo };
  if (opts.caption) payload.caption = opts.caption;
  if (opts.reply_markup) payload.reply_markup = opts.reply_markup;
  if (opts.parse_mode) payload.parse_mode = opts.parse_mode;
  return apiCall(token, "sendPhoto", payload);
}

/** Upload PNG once (or reuse Telegram file_id). Avoids slow remote QR URL fetch. */
export async function sendPhotoUpload(
  token: string,
  chatId: string | number,
  photo: string | Buffer,
  opts: { caption?: string; reply_markup?: unknown; parse_mode?: string } = {}
) {
  if (typeof photo === "string") {
    return sendPhoto(token, chatId, photo, opts);
  }

  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("photo", new Blob([new Uint8Array(photo)], { type: "image/png" }), "qr.png");
  if (opts.caption) form.append("caption", opts.caption);
  if (opts.parse_mode) form.append("parse_mode", opts.parse_mode);
  if (opts.reply_markup) form.append("reply_markup", JSON.stringify(opts.reply_markup));

  const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: "POST",
    body: form,
  });
  const body = (await res.json()) as { ok: boolean; result?: any; description?: string };
  if (!res.ok || !body.ok) {
    throw new Error(`Telegram sendPhoto: ${body.description || res.status}`);
  }
  return body.result as any;
}

export function photoFileId(msg: any): string | null {
  const sizes = msg?.photo;
  if (!Array.isArray(sizes) || !sizes.length) return null;
  return String(sizes[sizes.length - 1]?.file_id || "") || null;
}

export async function answerCallbackQuery(
  token: string,
  id: string,
  text?: string,
  showAlert = false
) {
  const payload: Record<string, unknown> = { callback_query_id: id };
  if (text) payload.text = text;
  if (showAlert) payload.show_alert = true;
  return apiCall(token, "answerCallbackQuery", payload);
}

export async function setMyCommands(token: string, commands: unknown[]) {
  return apiCall(token, "setMyCommands", { commands });
}

export async function setMyDescription(token: string, description: string) {
  return apiCall(token, "setMyDescription", { description });
}

export async function setMyShortDescription(token: string, description: string) {
  return apiCall(token, "setMyShortDescription", { short_description: description });
}

export async function getChat(token: string, chatId: string | number) {
  return apiCall(token, "getChat", { chat_id: chatId });
}

export async function getChatMember(token: string, chatId: string | number, userId: number) {
  return apiCall(token, "getChatMember", { chat_id: chatId, user_id: userId });
}

export async function leaveChat(token: string, chatId: string | number) {
  return apiCall(token, "leaveChat", { chat_id: chatId });
}

export async function deleteMessage(token: string, chatId: string | number, messageId: number) {
  return apiCall(token, "deleteMessage", { chat_id: chatId, message_id: messageId });
}

export async function deleteWebhook(token: string, dropPending = false) {
  return apiCall(token, "deleteWebhook", { drop_pending_updates: dropPending });
}

export async function setWebhook(token: string, url: string, secret?: string) {
  const payload: Record<string, unknown> = {
    url,
    drop_pending_updates: false,
    allowed_updates: [
      "message",
      "channel_post",
      "edited_message",
      "edited_channel_post",
      "callback_query",
      "my_chat_member",
    ],
  };
  if (secret) payload.secret_token = secret;
  return apiCall(token, "setWebhook", payload);
}

export async function getWebhookInfo(token: string) {
  return apiCall(token, "getWebhookInfo");
}

export async function getUpdates(token: string, offset?: number, timeout = 25) {
  const payload: Record<string, unknown> = {
    timeout,
    allowed_updates: [
      "message",
      "channel_post",
      "edited_message",
      "edited_channel_post",
      "callback_query",
      "my_chat_member",
    ],
  };
  if (offset != null) payload.offset = offset;
  // Long poll — longer fetch timeout
  const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout((timeout + 10) * 1000),
  });
  const body = (await res.json()) as { ok: boolean; result?: any[]; description?: string };
  if (!res.ok || !body.ok) throw new Error(body.description || `getUpdates ${res.status}`);
  return body.result || [];
}

export function normalizeUpdate(update: any) {
  const msg =
    update.message ||
    update.channel_post ||
    update.edited_message ||
    update.edited_channel_post;
  if (!msg) return null;
  const chat = msg.chat || {};
  const user = msg.from || {};
  return {
    update_id: update.update_id,
    kind: chat.type === "channel" ? "channel_post" : "message",
    chat_id: chat.id,
    chat_username: chat.username,
    chat_title: chat.title || chat.username || String(chat.id),
    chat_type: chat.type,
    from_id: user.id,
    from_is_bot: Boolean(user.is_bot),
    from_name: user.first_name || user.username || "channel/unknown",
    message_id: msg.message_id,
    text: msg.text || msg.caption || "",
    date: msg.date,
  };
}
