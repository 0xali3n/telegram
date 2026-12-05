import { makeUniqueUsdtAmount, tronUsdtQrPayload } from "@/lib/checkoutAmount";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import {
  paymentAddressFromEnv,
  paymentNetworkFromEnv,
  supabaseAdmin,
} from "@/lib/supabaseAdmin";
import { PLANS, priceForChannels, type PlanCode } from "@/lib/brand";
import { parseTelegramIdentity } from "@/lib/telegramIdentity";
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";

const HOUR = 60 * 60 * 1000;

type Body = {
  name?: string;
  telegramId?: string;
  plan?: string;
  planLabel?: string;
  amount?: number;
  preferredAmountUsdt?: string;
  channelCount?: number;
};

function resolveBase(plan: PlanCode, channelCount: number, clientAmount: number): number {
  if (plan === "custom") return priceForChannels(channelCount);
  const p = PLANS.find((x) => x.code === plan);
  if (p) return p.amount;
  return Math.round(clientAmount);
}

function publicId(): string {
  return `ord_${randomBytes(8).toString("hex")}`;
}

function validPreferred(raw: string | undefined, base: number): string | null {
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (Math.floor(n) !== base) return null;
  if (n <= base || n >= base + 1) return null;
  return n.toFixed(4);
}

/** Local CRT / next dev — no IP/Telegram order spam gates. */
const RELAX_CHECKOUT_LIMITS = process.env.NODE_ENV !== "production";

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    if (!RELAX_CHECKOUT_LIMITS) {
      const ipGate = rateLimit(`checkout:ip:${ip}`, { limit: 8, windowMs: HOUR });
      if (!ipGate.ok) {
        return NextResponse.json(
          {
            ok: false,
            error: `Too many checkout attempts. Try again in ~${ipGate.retryAfterSec}s.`,
          },
          { status: 429, headers: { "Retry-After": String(ipGate.retryAfterSec) } },
        );
      }
    }

    const body = (await req.json()) as Body;
    const name = String(body.name || "").trim();
    const parsedTg = parseTelegramIdentity(String(body.telegramId || ""));
    const telegramId = parsedTg?.stored || "";
    const plan = String(body.plan || "").trim() as PlanCode;
    const fixedCount = plan === "custom" ? 0 : Number(PLANS.find((x) => x.code === plan)?.channels || 0);
    const channelCount = plan === "custom" ? Number(body.channelCount) || 0 : fixedCount;
    const channels: string[] = [];

    if (!name || name.length < 2) {
      return NextResponse.json({ ok: false, error: "Invalid name" }, { status: 400 });
    }
    if (!parsedTg || !telegramId) {
      return NextResponse.json(
        { ok: false, error: "Invalid Telegram @username or link" },
        { status: 400 },
      );
    }
    if (!["1ch", "3ch", "10ch", "custom"].includes(plan)) {
      return NextResponse.json({ ok: false, error: "Invalid plan" }, { status: 400 });
    }
    if (!Number.isFinite(channelCount) || channelCount < 1) {
      return NextResponse.json({ ok: false, error: "Invalid channel count" }, { status: 400 });
    }

    if (!RELAX_CHECKOUT_LIMITS) {
      const tgGate = rateLimit(`checkout:tg:${telegramId.toLowerCase()}`, {
        limit: 4,
        windowMs: HOUR,
      });
      if (!tgGate.ok) {
        return NextResponse.json(
          {
            ok: false,
            error: `Too many orders for this Telegram ID. Try again in ~${tgGate.retryAfterSec}s.`,
          },
          { status: 429, headers: { "Retry-After": String(tgGate.retryAfterSec) } },
        );
      }
    }

    const base = resolveBase(plan, channelCount, Number(body.amount) || 0);
    if (base <= 0) {
      return NextResponse.json({ ok: false, error: "Invalid amount" }, { status: 400 });
    }

    const sb = supabaseAdmin();

    // Cap unpaid / open rows per Telegram so spam can't fill the table (prod only).
    if (!RELAX_CHECKOUT_LIMITS) {
      const since = new Date(Date.now() - HOUR).toISOString();
      const { count: openCount } = await sb
        .from("web_orders")
        .select("id", { count: "exact", head: true })
        .eq("telegram_id", telegramId)
        .in("status", ["awaiting_payment", "submitted"])
        .gte("created_at", since);

      if ((openCount ?? 0) >= 3) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "You already have open unpaid orders. Finish or wait for review before creating more.",
          },
          { status: 429 },
        );
      }
    }

    let address = paymentAddressFromEnv();
    let network = paymentNetworkFromEnv();
    try {
      const { data: settings } = await sb
        .from("payment_settings")
        .select("trc20_address,network_label")
        .eq("id", 1)
        .maybeSingle();
      if (settings?.trc20_address) address = String(settings.trc20_address).trim();
      if (settings?.network_label) network = String(settings.network_label).trim();
    } catch {
      /* env fallback */
    }

    if (!address || !address.startsWith("T") || address.length < 30) {
      return NextResponse.json(
        { ok: false, error: "Payment wallet not configured yet" },
        { status: 503 },
      );
    }

    const demoWallet = /replaceme|demo|xyzind/i.test(address);
    const planLabel =
      String(body.planLabel || "").trim() ||
      (plan === "custom" ? `Custom · ${channelCount} channels` : plan);

    const preferred = validPreferred(body.preferredAmountUsdt, base);
    let expected = "";
    let row: Record<string, unknown> | null = null;
    let lastError = "";

    for (let attempt = 0; attempt < 12; attempt++) {
      expected =
        attempt === 0 && preferred ? preferred : makeUniqueUsdtAmount(base);
      const insert = {
        public_id: publicId(),
        full_name: name,
        telegram_id: telegramId,
        plan_code: plan,
        plan_label: planLabel,
        channel_count: channelCount,
        channels,
        base_amount_usdt: base,
        expected_amount_usdt: expected,
        network_label: network,
        pay_address: address,
        status: "awaiting_payment",
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await sb.from("web_orders").insert(insert).select("*").single();
      if (!error && data) {
        row = data as Record<string, unknown>;
        break;
      }
      lastError = error?.message || "insert failed";
      if (error && !/unique|duplicate/i.test(error.message)) {
        // Table missing etc.
        return NextResponse.json(
          {
            ok: false,
            error: lastError.includes("web_orders")
              ? "Run supabase/web_orders.sql in Supabase, then retry."
              : lastError,
          },
          { status: 500 },
        );
      }
    }

    if (!row) {
      return NextResponse.json(
        { ok: false, error: lastError || "Could not allocate unique amount" },
        { status: 500 },
      );
    }

    // Same Telegram person already has a portal login → keep same credentials after approve
    let returningCustomer = false;
    try {
      const needle = telegramId.toLowerCase();
      const { data: byName } = await sb
        .from("users")
        .select("telegram_id")
        .ilike("username", needle)
        .limit(1)
        .maybeSingle();
      let tid = byName?.telegram_id != null ? Number(byName.telegram_id) : NaN;
      if (!Number.isFinite(tid) && /^\d{5,15}$/.test(needle)) tid = Number(needle);
      if (Number.isFinite(tid) && tid > 0) {
        const { data: acc } = await sb
          .from("customer_accounts")
          .select("username")
          .eq("telegram_id", tid)
          .maybeSingle();
        returningCustomer = Boolean(acc?.username);
      }
    } catch {
      /* ignore lookup */
    }

    return NextResponse.json({
      ok: true,
      returningCustomer,
      order: {
        id: row.public_id,
        amountUsdt: expected,
        baseAmountUsdt: base,
        address,
        network,
        qrPayload: tronUsdtQrPayload(address, expected),
        planLabel,
        telegramId,
        name,
        channels,
        status: row.status,
        demoWallet,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Server error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
