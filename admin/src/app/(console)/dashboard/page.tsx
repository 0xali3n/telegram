import { fetchHealth, fetchOverview, ApiError } from "@/lib/api";
import { StatusPill } from "@/components/StatusPill";
import { ConsoleClient } from "@/components/ConsoleClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let error: string | null = null;
  const [health, overview] = await Promise.all([
    fetchHealth().catch((e) => {
      error = e instanceof ApiError ? e.message : "API offline";
      return null;
    }),
    fetchOverview().catch((e) => {
      if (!error) error = e instanceof ApiError ? e.message : "Admin call failed";
      return null;
    }),
  ]);

  const poller = overview?.poller || health?.poller;
  const stats = overview?.stats || {
    customers: 0,
    active_plans: 0,
    pending_payment: 0,
    verified_channels: 0,
    pending_channels: 0,
    paused_channels: 0,
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl tracking-tight">Console</h1>
          <p className="mt-1 text-[var(--muted)]">
            Approve payments, pause automation, remove channels — one screen.
          </p>
        </div>
        <StatusPill
          value={poller?.running ? `@${overview?.bot?.username || "bot"} online` : "bot down"}
          tone={poller?.running ? "ok" : "danger"}
        />
      </div>

      {error ? (
        <p className="border border-[#f0cfcf] bg-[#fff5f5] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Customers", value: stats.customers },
          { label: "Active", value: stats.active_plans },
          { label: "Pay review", value: stats.pending_payment },
          { label: "Live channels", value: stats.verified_channels },
          { label: "Paused", value: stats.paused_channels || 0 },
        ].map((s) => (
          <div
            key={s.label}
            className="border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-4"
          >
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">{s.label}</p>
            <p className="mt-1 font-display text-2xl">{s.value}</p>
          </div>
        ))}
      </section>

      {overview ? <ConsoleClient overview={overview} /> : null}
    </div>
  );
}
