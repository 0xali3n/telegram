import { BRAND } from "@/lib/brand";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { NextResponse } from "next/server";

function botStartUrl(orderId: string): string {
  const bot = BRAND.botUsername.replace(/^@/, "");
  // Telegram start payload: A–Z a–z 0–9 _ (max 64). Order public_id fits.
  const payload = orderId.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 64);
  return `https://t.me/${bot}?start=${payload}`;
}

/**
 * User claims they paid. This does NOT unlock access.
 * Status becomes `submitted` for admin / chain watcher to confirm.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { orderId?: string; confirmedTelegram?: boolean };
    const orderId = String(body.orderId || "").trim();
    if (!orderId) {
      return NextResponse.json({ ok: false, error: "Missing order" }, { status: 400 });
    }
    if (!body.confirmedTelegram) {
      return NextResponse.json(
        { ok: false, error: "Confirm your Telegram username first" },
        { status: 400 },
      );
    }

    const sb = supabaseAdmin();
    const { data: existing, error: findErr } = await sb
      .from("web_orders")
      .select("public_id,status,telegram_id,expected_amount_usdt")
      .eq("public_id", orderId)
      .maybeSingle();

    if (findErr || !existing) {
      return NextResponse.json({ ok: false, error: "Order not found" }, { status: 404 });
    }

    const connect = {
      botUsername: BRAND.botUsername,
      botStartUrl: botStartUrl(orderId),
      portalUrl: BRAND.portalUrl,
    };

    if (existing.status === "paid") {
      return NextResponse.json({
        ok: true,
        status: "paid",
        message: "Already confirmed. Connect the bot if you haven’t, then check Telegram for login.",
        ...connect,
      });
    }

    if (existing.status === "submitted") {
      return NextResponse.json({
        ok: true,
        status: "submitted",
        message: "Already marked. Connect the bot so we can DM your portal login after approval.",
        ...connect,
      });
    }

    if (existing.status !== "awaiting_payment") {
      return NextResponse.json({ ok: false, error: "Order is closed" }, { status: 409 });
    }

    const { data: full, error: updErr } = await sb
      .from("web_orders")
      .update({
        status: "submitted",
        submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("public_id", orderId)
      .eq("status", "awaiting_payment")
      .select("*")
      .maybeSingle();

    if (updErr) {
      return NextResponse.json({ ok: false, error: updErr.message }, { status: 500 });
    }

    const order = full || existing;
    // Mirror into users so admin sees pending approval
    try {
      const tid = Number(order.telegram_id);
      if (Number.isFinite(tid) && tid > 0) {
        const channels = Array.isArray((order as any).channels) ? (order as any).channels : [];
        const channelRows = channels.map((username: string) => ({
          username: String(username).replace(/^@/, "").toLowerCase(),
          chat_id: null,
          title: null,
          status: "pending",
          verified_at: null,
        }));
        await sb.from("users").upsert(
          {
            telegram_id: tid,
            first_name: String((order as any).full_name || "").trim() || null,
            selected_plan: String((order as any).plan_code || "1ch"),
            plan_status: "pending_payment",
            payment_status: "pending",
            payment_amount: Math.round(Number((order as any).expected_amount_usdt) || 0) || null,
            payment_method: "usdt_trc20",
            flow_state: "await_payment",
            channel_username: channelRows[0]?.username || null,
            channel_status: channelRows[0] ? "pending" : null,
            channels: channelRows,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "telegram_id" },
        );
      }
    } catch (syncErr) {
      console.warn("users sync after mark-paid failed", syncErr);
    }

    return NextResponse.json({
      ok: true,
      status: "submitted",
      message:
        "Marked as paid. Open the bot and tap Start so we can send your portal login after approval.",
      telegramId: existing.telegram_id,
      amountUsdt: existing.expected_amount_usdt,
      ...connect,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Server error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
