import { NextResponse } from "next/server";
import { getPortalSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { daysRemaining, isPlanLive } from "@/lib/plan";

export async function GET() {
  const session = await getPortalSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const sb = supabaseAdmin();
  const { data: user, error } = await sb
    .from("users")
    .select("*")
    .eq("telegram_id", session.telegramId)
    .maybeSingle();
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!user) {
    return NextResponse.json({ ok: false, error: "Profile not found" }, { status: 404 });
  }
  const channels = Array.isArray(user.channels) ? user.channels : [];
  return NextResponse.json({
    ok: true,
    account: {
      username: session.username,
      telegram_id: session.telegramId,
      telegram_username: user.username || null,
      first_name: user.first_name,
      selected_plan: user.selected_plan,
      plan_status: user.plan_status,
      payment_status: user.payment_status,
      plan_started_at: user.plan_started_at,
      plan_expires_at: user.plan_expires_at,
      days_remaining: daysRemaining(user.plan_expires_at),
      active: isPlanLive(user),
      channel_slots: user.channel_slots ?? null,
      channels,
      channel_username: user.channel_username,
      channel_status: user.channel_status,
      paid_at: user.paid_at,
    },
  });
}
