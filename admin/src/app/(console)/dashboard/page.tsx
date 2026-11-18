import Link from "next/link";
import { fetchHealth, fetchOverview, ApiError } from "@/lib/api";
import { StatusPill } from "@/components/StatusPill";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let error: string | null = null;

  // Health is free/local; overview is one authenticated round-trip (was 3 sequential).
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
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl tracking-tight">Overview</h1>
          <p className="mt-1 text-[var(--muted)]">
            Live operators console — Node API → Supabase. Secrets stay on the API.
          </p>
        </div>
        <StatusPill
          value={poller?.running ? "bot online" : "bot down"}
          tone={poller?.running ? "ok" : "danger"}
        />
      </div>

      {error ? (
        <p className="border border-[#f0cfcf] bg-[#fff5f5] px-4 py-3 text-sm text-[var(--danger)]">
          API issue: {error}. Start the bot with <code>npm start</code> in the project root.
        </p>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Customers", value: String(stats.customers), href: "/users" },
          { label: "Active plans", value: String(stats.active_plans), href: "/users" },
          { label: "Verified", value: String(stats.verified_channels), href: "/channels" },
          { label: "Pending channels", value: String(stats.pending_channels), href: "/channels" },
          { label: "Awaiting payment", value: String(stats.pending_payment), href: "/users" },
        ].map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className="border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-5 transition hover:border-[var(--accent)]"
          >
            <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">{s.label}</p>
            <p className="mt-2 font-display text-3xl">{s.value}</p>
          </Link>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="border border-[var(--line)] bg-[var(--bg-elevated)] p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl">Bot runtime</h2>
            <StatusPill
              value={poller?.running ? "running" : "down"}
              tone={poller?.running ? "ok" : "danger"}
            />
          </div>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-4 border-b border-[var(--line)] py-2">
              <dt className="text-[var(--muted)]">Bot</dt>
              <dd>@{overview?.bot?.username || "—"}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-[var(--line)] py-2">
              <dt className="text-[var(--muted)]">Mode</dt>
              <dd>{poller?.mode || "—"}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-[var(--line)] py-2">
              <dt className="text-[var(--muted)]">Updates seen</dt>
              <dd>{poller?.updates_seen ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-[var(--line)] py-2">
              <dt className="text-[var(--muted)]">Echoed / deleted</dt>
              <dd>
                {poller?.echoed ?? 0} / {poller?.deleted ?? 0}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-[var(--muted)]">Last error</dt>
              <dd className="max-w-[60%] text-right text-[var(--danger)]">
                {poller?.last_error || "none"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="border border-[var(--line)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display text-xl">Operator tools</h2>
          <ul className="mt-4 space-y-3 text-sm">
            <li>
              <Link className="text-[var(--accent)] underline-offset-2 hover:underline" href="/users">
                Customers — mark paid, review plans →
              </Link>
            </li>
            <li>
              <Link
                className="text-[var(--accent)] underline-offset-2 hover:underline"
                href="/channels"
              >
                Channels — revoke / leave →
              </Link>
            </li>
            <li>
              <Link
                className="text-[var(--accent)] underline-offset-2 hover:underline"
                href="/activity"
              >
                Activity — recent Telegram events →
              </Link>
            </li>
            <li className="text-[var(--muted)]">
              Live SSE feed:{" "}
              <a
                className="text-[var(--accent)] underline-offset-2 hover:underline"
                href="http://127.0.0.1:8000/live"
                target="_blank"
                rel="noreferrer"
              >
                /live
              </a>
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
