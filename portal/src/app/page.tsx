import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PortalDashboard } from "@/components/PortalDashboard";
import { getPortalSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { daysRemaining, isPlanLive } from "@/lib/plan";

export default async function PortalPage() {
  const session = await getPortalSession();
  if (!session) redirect("/login");

  const sb = supabaseAdmin();
  const { data: user } = await sb
    .from("users")
    .select("*")
    .eq("telegram_id", session.telegramId)
    .maybeSingle();

  if (!user) {
    return (
      <AppShell title="Portal" subtitle="Profile missing — contact support.">
        <p className="text-sm text-ink-soft">No profile found for this login. Contact support.</p>
      </AppShell>
    );
  }

  const account = {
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
    channels: Array.isArray(user.channels) ? user.channels : [],
    paid_at: user.paid_at,
  };

  return (
    <AppShell title="Your account" subtitle="Manage your plan and channels.">
      <PortalDashboard account={account} />
    </AppShell>
  );
}
