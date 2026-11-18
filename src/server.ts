import crypto from "node:crypto";
import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import * as auth from "./auth.js";
import * as botFlow from "./botFlow.js";
import { botToken, env, telegramMode } from "./config.js";
import * as db from "./db.js";
import { hub } from "./hub.js";
import {
  getBotId,
  getBotSnapshot,
  getBotUsername,
  handleUpdate,
  pollStatus,
  startTelegram,
  stopTelegram,
} from "./poller.js";
import * as store from "./store.js";
import * as tg from "./tg.js";

function adminHeaders(req: Request) {
  return {
    adminToken: (req.header("x-admin-token") || req.header("X-Admin-Token") || null) as string | null,
    authorization: (req.header("authorization") || null) as string | null,
  };
}

function requireAdminMw(req: Request, _res: Response, next: NextFunction) {
  try {
    requireAdminOrThrow(req);
    next();
  } catch (err: any) {
    next(err);
  }
}

function requireAdminOrThrow(req: Request) {
  return auth.requireAdmin(adminHeaders(req));
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cardHtml(it: any) {
  const text = escapeHtml((it.text || "").trim() || "(no text)");
  const title = escapeHtml(String(it.chat_title || ""));
  const who = escapeHtml(String(it.from_name || ""));
  const when = escapeHtml(String(it.received_at || ""));
  const kind = escapeHtml(String(it.kind || ""));
  const uid = escapeHtml(String(it.update_id || ""));
  return `<article data-id="${uid}"><header><strong>${title}</strong> · ${who} · <span>${kind}</span><br><small>${when}</small></header><pre>${text}</pre></article>`;
}

async function resolvePostChannel(channel?: string | number | null) {
  if (channel != null && String(channel).trim()) return channel;
  const verified = await db.listVerifiedChannelIds();
  if (!verified.size) {
    throw Object.assign(
      new Error(
        "No verified channels in Supabase yet. Complete bot /start → verify first, or pass channel=@username."
      ),
      { status: 400 }
    );
  }
  return verified.values().next().value!;
}

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  app.get("/", (_req, res) => {
    res.json({
      ok: true,
      service: "ind-protection",
      mode: pollStatus.mode,
      endpoints: {
        "GET /health": "server + poller/webhook status",
        "GET /bot": "bot identity",
        "GET /live": "live incoming viewer",
        "POST /telegram/webhook": "Telegram updates (TELEGRAM_MODE=webhook)",
        "GET /admin/users": "list customers (X-Admin-Token)",
        "GET /admin/channels": "list channels (X-Admin-Token)",
        "DELETE /admin/channels/{chat_id}": "revoke + leave channel",
        "POST /post": "post JSON to a verified channel",
      },
    });
  });

  app.post("/telegram/webhook", async (req, res, next) => {
    try {
      if (telegramMode() !== "webhook") {
        res.status(503).json({ detail: "Webhook mode disabled" });
        return;
      }
      const expected = env("WEBHOOK_SECRET");
      const got = req.header("x-telegram-bot-api-secret-token") || "";
      if (expected) {
        if (
          got.length !== expected.length ||
          !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected))
        ) {
          res.status(401).json({ detail: "Bad webhook secret" });
          return;
        }
      }
      if (getBotId() == null) {
        res.status(503).json({ detail: "Bot not booted" });
        return;
      }
      await handleUpdate(botToken(), req.body);
      pollStatus.last_error = null;
      res.json({ ok: true });
    } catch (err) {
      pollStatus.last_error = String((err as any)?.message || err);
      next(err);
    }
  });

  app.post("/admin/auth/login", async (req, res, next) => {
    try {
      const username = String(req.body?.username || "");
      const password = String(req.body?.password || "");
      if (!username || !password) {
        res.status(400).json({ detail: "username and password required" });
        return;
      }
      const op = await auth.authenticateOperator(username, password);
      if (!op) {
        res.status(401).json({ detail: "Invalid username or password" });
        return;
      }
      const token = auth.issueSession(op);
      res.json({
        ok: true,
        token,
        expires_in: auth.SESSION_TTL_SEC,
        operator: { id: op.id, username: op.username },
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/admin/auth/me", (req, res, next) => {
    try {
      const kind = requireAdminOrThrow(req);
      const headers = adminHeaders(req);
      let session = "";
      const authz = headers.authorization || "";
      if (authz.toLowerCase().startsWith("bearer ")) session = authz.slice(7).trim();
      else if (headers.adminToken && headers.adminToken.includes(".")) session = headers.adminToken;
      const payload = session ? auth.parseSession(session) : null;
      res.json({
        ok: true,
        operator: kind.kind === "operator" ? kind.payload : payload,
        machine_token: kind.kind === "machine",
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/admin/users", requireAdminMw, async (_req, res, next) => {
    try {
      const users = await db.listUsersAdmin();
      res.json({ ok: true, count: users.length, users });
    } catch (err) {
      next(err);
    }
  });

  app.get("/admin/channels", requireAdminMw, async (_req, res, next) => {
    try {
      const channels = await db.listAllChannels();
      res.json({ ok: true, count: channels.length, channels });
    } catch (err) {
      next(err);
    }
  });

  app.get("/admin/overview", requireAdminMw, async (_req, res, next) => {
    try {
      const [overview, pending_payments, payment_settings] = await Promise.all([
        db.adminOverviewStats(),
        db.listPendingPayments(),
        db.getPaymentSettings(),
      ]);
      const snap = getBotSnapshot();
      res.json({
        ok: true,
        bot: { id: snap.id, username: snap.username, name: snap.name },
        poller: pollStatus,
        stats: overview.stats,
        users: overview.users,
        channels: overview.channels,
        pending_payments,
        payment_settings,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/admin/payment-settings", requireAdminMw, async (_req, res, next) => {
    try {
      const settings = await db.getPaymentSettings(true);
      res.json({ ok: true, settings });
    } catch (err) {
      next(err);
    }
  });

  app.put("/admin/payment-settings", requireAdminMw, async (req, res, next) => {
    try {
      const settings = await db.updatePaymentSettings({
        trc20_address: String(req.body?.trc20_address || ""),
        network_label: req.body?.network_label,
        qr_image_url:
          req.body?.qr_image_url === undefined ? undefined : req.body.qr_image_url || null,
      });
      res.json({ ok: true, settings });
    } catch (err: any) {
      err.status = err.status || 400;
      next(err);
    }
  });

  app.get("/admin/payments/pending", requireAdminMw, async (_req, res, next) => {
    try {
      const payments = await db.listPendingPayments();
      res.json({ ok: true, count: payments.length, payments });
    } catch (err) {
      next(err);
    }
  });

  app.post("/admin/users/:telegramId/mark-paid", requireAdminMw, async (req, res, next) => {
    try {
      const telegramId = Number(req.params.telegramId);
      const user = await db.getUser(telegramId);
      if (!user) {
        res.status(404).json({ detail: "User not found" });
        return;
      }
      if (!user.selected_plan) {
        res.status(400).json({ detail: "User has no selected plan" });
        return;
      }
      const sub = await db.markSubscriptionPaid(telegramId);
      try {
        await botFlow.notifyPaymentApproved(botToken(), telegramId, getBotUsername());
      } catch (notifyErr: any) {
        // Approval still succeeds even if Telegram DM fails
        console.warn("notifyPaymentApproved failed", notifyErr?.message || notifyErr);
      }
      res.json({ ok: true, subscription: sub, user: await db.getUser(telegramId) });
    } catch (err) {
      next(err);
    }
  });

  app.post("/admin/channels/:chatId/pause", requireAdminMw, async (req, res, next) => {
    try {
      const chatId = Number(req.params.chatId);
      const updated = await db.setChannelPaused(chatId, true);
      if (!updated) {
        res.status(404).json({ detail: "Channel not found" });
        return;
      }
      pollStatus.verified_channels = (await db.listVerifiedChannelIds()).size;
      res.json({ ok: true, channel: updated, paused: true });
    } catch (err) {
      next(err);
    }
  });

  app.post("/admin/channels/:chatId/resume", requireAdminMw, async (req, res, next) => {
    try {
      const chatId = Number(req.params.chatId);
      const updated = await db.setChannelPaused(chatId, false);
      if (!updated) {
        res.status(404).json({ detail: "Channel not found" });
        return;
      }
      pollStatus.verified_channels = (await db.listVerifiedChannelIds()).size;
      res.json({ ok: true, channel: updated, paused: false });
    } catch (err) {
      next(err);
    }
  });

  app.delete("/admin/channels/:chatId", requireAdminMw, async (req, res, next) => {
    try {
      const chatId = Number(req.params.chatId);
      const revoked = await db.revokeChannel(chatId);
      let left = false;
      let leave_error: string | null = null;
      try {
        await tg.leaveChat(botToken(), chatId);
        left = true;
      } catch (exc: any) {
        leave_error = String(exc?.message || exc);
      }
      pollStatus.verified_channels = (await db.listVerifiedChannelIds()).size;
      res.json({ ok: true, revoked, left, leave_error });
    } catch (err) {
      next(err);
    }
  });

  app.post("/admin/channels/:chatId/leave", requireAdminMw, async (req, res, next) => {
    try {
      const chatId = Number(req.params.chatId);
      await tg.leaveChat(botToken(), chatId);
      res.json({ ok: true, left: true, chat_id: chatId });
    } catch (err: any) {
      err.status = 502;
      next(err);
    }
  });

  app.get("/health", (_req, res) => {
    res.json({ ok: true, poller: pollStatus });
  });

  app.get("/bot", async (req, res, next) => {
    try {
      const refresh = String(req.query.refresh || "") === "1";
      let snap = getBotSnapshot();
      if (refresh || snap.id == null) {
        const me = await tg.getMe(botToken());
        snap = {
          id: Number(me.id),
          username: me.username || snap.username,
          name: me.first_name || snap.name,
        };
      }
      res.json({
        ok: true,
        bot: { id: snap.id, username: snap.username, name: snap.name },
        // Cached at boot / after updates — never blocks page nav on Telegram or Supabase
        supabase_verified_channels_count: Number(pollStatus.verified_channels ?? 0),
        poller: pollStatus,
      });
    } catch (err: any) {
      err.status = err.status || 502;
      next(err);
    }
  });

  app.get("/incoming", (req, res) => {
    const limit = Number(req.query.limit || 50);
    const items = store.listIncoming(limit);
    res.json({ ok: true, poller: pollStatus, count: items.length, items });
  });

  app.delete("/incoming", (_req, res) => {
    store.clearIncoming();
    res.json({ ok: true, cleared: true });
  });

  app.get("/live/stream", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const send = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };
    send({ type: "hello", poller: pollStatus });

    const unsub = hub.subscribe((item) => {
      send({ type: "message", item, poller: pollStatus });
    });
    const ping = setInterval(() => send({ type: "ping", poller: pollStatus }), 25000);

    req.on("close", () => {
      clearInterval(ping);
      unsub();
    });
  });

  app.get("/live", (_req, res) => {
    const items = store.listIncoming(40);
    const body = items.length
      ? items.map(cardHtml).join("\n")
      : '<p id="empty" class="empty">No messages yet. Send something in your group/channel…</p>';
    const err = pollStatus.last_error;
    const errHtml = err
      ? `<p id='err' class='err'>Poller error: ${escapeHtml(String(err))}</p>`
      : "<p id='err' class='err' hidden></p>";
    const running = pollStatus.running ? "yes" : "no";

    res.type("html").send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>Live Telegram fetch</title>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; margin: 24px; background: #0f1419; color: #e7ecf3; }
    h1 { font-size: 1.25rem; margin: 0 0 8px; }
    .meta { color: #9aa4b2; margin-bottom: 16px; font-size: 0.9rem; }
    .err { color: #ff8e8e; }
    .empty { color: #9aa4b2; }
    .ok { color: #8dde9a; }
    article { background: #1a2332; border: 1px solid #2b384c; border-radius: 10px; padding: 12px 14px; margin: 10px 0; }
    article.new { border-color: #3d7ea6; }
    header { color: #9aa4b2; font-size: 0.85rem; margin-bottom: 8px; }
    pre { white-space: pre-wrap; word-break: break-word; margin: 0; font-family: inherit; }
    a { color: #7cb7ff; }
  </style>
</head>
<body>
  <h1>Live fetch</h1>
  <p class="meta">
    Status: <strong id="status" class="ok">connecting…</strong> ·
    poller: <strong id="poller">${running}</strong> ·
    echo: <strong id="echo">${pollStatus.echo_enabled ? "on" : "off"}</strong> ·
    updates: <strong id="seen">${pollStatus.updates_seen || 0}</strong> ·
    echoed: <strong id="echoed">${pollStatus.echoed || 0}</strong> ·
    deleted: <strong id="deleted">${pollStatus.deleted || 0}</strong> ·
    <a href="/incoming">JSON</a>
  </p>
  ${errHtml}
  <p class="meta">
    Auto-echo: admin posts in channel → bot posts tagged version → <strong>deletes original</strong>.
    Bot needs channel right: <strong>Delete Messages</strong>. DMs/groups ignored.
  </p>
  <div id="feed">${body}</div>
  <script>
    function esc(s) {
      return String(s ?? '').replace(/[&<>"']/g, c => ({
        '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
      })[c]);
    }
    function card(it) {
      const text = esc((it.text || '').trim() || '(no text)');
      return \`<article class="new" data-id="\${esc(it.update_id)}">
        <header><strong>\${esc(it.chat_title)}</strong> · \${esc(it.from_name)} ·
        <span>\${esc(it.kind)}</span><br><small>\${esc(it.received_at)}</small></header>
        <pre>\${text}</pre></article>\`;
    }
    function applyPoller(p) {
      if (!p) return;
      document.getElementById('poller').textContent = p.running ? 'yes' : 'no';
      document.getElementById('echo').textContent = p.echo_enabled ? 'on' : 'off';
      document.getElementById('seen').textContent = p.updates_seen ?? 0;
      document.getElementById('echoed').textContent = p.echoed ?? 0;
      document.getElementById('deleted').textContent = p.deleted ?? 0;
      const err = document.getElementById('err');
      if (p.last_error) {
        err.hidden = false;
        err.textContent = 'Poller error: ' + p.last_error;
      } else {
        err.hidden = true;
        err.textContent = '';
      }
    }
    const feed = document.getElementById('feed');
    const status = document.getElementById('status');
    const es = new EventSource('/live/stream');
    es.onopen = () => { status.textContent = 'live (push)'; status.className = 'ok'; };
    es.onerror = () => { status.textContent = 'reconnecting…'; status.className = 'err'; };
    es.onmessage = (ev) => {
      let data;
      try { data = JSON.parse(ev.data); } catch { return; }
      applyPoller(data.poller);
      if (data.type !== 'message' || !data.item) return;
      const empty = document.getElementById('empty');
      if (empty) empty.remove();
      const id = String(data.item.update_id ?? '');
      if (id && feed.querySelector(\`[data-id="\${CSS.escape(id)}"]\`)) return;
      feed.insertAdjacentHTML('afterbegin', card(data.item));
    };
  </script>
</body>
</html>`);
  });

  app.post("/post", async (req, res, next) => {
    try {
      const text = String(req.body?.text || "").trim();
      if (!text) {
        res.status(400).json({ detail: "text required" });
        return;
      }
      const chatId = await resolvePostChannel(req.body?.channel);
      const msg = await tg.sendMessage(botToken(), chatId, text);
      res.json({ ok: true, channel: chatId, message_id: msg.message_id });
    } catch (err) {
      next(err);
    }
  });

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = Number(err?.status || err?.statusCode || 500);
    res.status(status).json({ detail: err?.message || "Internal error" });
  });

  return app;
}

export async function startServer(port: number) {
  await db.initDb();
  await startTelegram();
  const app = createApp();
  const server = app.listen(port, "127.0.0.1", () => {
    console.log(`Ind Protection API on http://127.0.0.1:${port}`);
    console.log(`Live: http://127.0.0.1:${port}/live`);
    console.log(`Mode: ${pollStatus.mode} · bot @${getBotUsername()}`);
  });
  const shutdown = () => {
    stopTelegram();
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  return server;
}
