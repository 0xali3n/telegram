import crypto from "node:crypto";
import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import * as auth from "./auth.js";
import * as botFlow from "./botFlow.js";
import { botToken, env, telegramMode } from "./config.js";
import * as db from "./db.js";
import {
  getBotId,
  getBotSnapshot,
  getBotUsername,
  handleUpdate,
  invalidateVerifiedCache,
  pollStatus,
  startTelegram,
  stopTelegram,
} from "./poller.js";
import * as session from "./session.js";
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
      const [overview, pending_payments] = await Promise.all([
        db.adminOverviewStats(),
        db.listPendingPayments(),
      ]);
      const snap = getBotSnapshot();
      res.json({
        ok: true,
        bot: { id: snap.id, username: snap.username, name: snap.name },
        poller: pollStatus,
        ai: {
          enabled: Boolean(pollStatus.ai_enabled),
          model: pollStatus.ai_model || null,
          rag: Boolean(pollStatus.ai_rag),
          moderation: Boolean(pollStatus.ai_moderation),
          policy_index: pollStatus.ai_policy_index || null,
          rewrites: Number(pollStatus.ai_rewrites || 0),
          sanitized: Number(pollStatus.ai_sanitized || 0),
          scrubbed: Number(pollStatus.ai_scrubbed || 0),
          skipped: Number(pollStatus.ai_skipped || 0),
          errors: Number(pollStatus.ai_errors || 0),
          rag_hits: Number(pollStatus.ai_rag_hits || 0),
        },
        stats: overview.stats,
        users: overview.users,
        channels: overview.channels,
        pending_payments,
      });
    } catch (err) {
      next(err);
    }
  });

  /** Demo: paste a draft → see cleaned before/after (does not post to Telegram). */
  app.post("/admin/ai/preview", requireAdminMw, async (req, res, next) => {
    try {
      const draft = String(req.body?.draft || "").trim();
      if (!draft) {
        res.status(400).json({ detail: "draft required" });
        return;
      }
      const { previewRewrite } = await import("./ai.js");
      const result = await previewRewrite(draft);
      res.json(result);
    } catch (err) {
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
      await session.refresh(telegramId);
      invalidateVerifiedCache();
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
      if (updated.telegram_id) await session.refresh(Number(updated.telegram_id));
      invalidateVerifiedCache();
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
      if (updated.telegram_id) await session.refresh(Number(updated.telegram_id));
      invalidateVerifiedCache();
      res.json({ ok: true, channel: updated, paused: false });
    } catch (err) {
      next(err);
    }
  });

  app.delete("/admin/channels/:chatId", requireAdminMw, async (req, res, next) => {
    try {
      const chatId = Number(req.params.chatId);
      const revoked = await db.revokeChannel(chatId);
      if (revoked?.telegram_id) await session.refresh(Number(revoked.telegram_id));
      let left = false;
      let leave_error: string | null = null;
      try {
        await tg.leaveChat(botToken(), chatId);
        left = true;
      } catch (exc: any) {
        leave_error = String(exc?.message || exc);
      }
      invalidateVerifiedCache();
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
