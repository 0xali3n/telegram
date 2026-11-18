import Link from "next/link";
import { fetchBot, fetchHealth, fetchUsers, ApiError } from "@/lib/api";
import { StatusPill } from "@/components/StatusPill";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let healthError: string | null = null;
  let usersError: string | null = null;

  const health = await fetchHealth().catch((e) => {
    healthError = e instanceof ApiError ? e.message : "API offline";
    return null;
  });
  const bot = await fetchBot().catch(() => null);
  const users = await fetchUsers().catch((e) => {
    usersError = e instanceof ApiError ? e.message : "Auth failed";
    return [];
  });

  const active = users.filter((u) => u.plan_status === "active").length;
  const verified = users.filter((u) => u.channel_status === "verified").length;
  const pendingPay = users.filter((u) => u.plan_status === "pending_payment").length;
  const poller = health?.poller;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl tracking-tight">Overview</h1>
        <p className="mt-1 text-[var(--muted)]">
          Live view from FastAPI → Supabase. Secrets never leave the API server.
        </p>
      </div>

      {healthError ? (
        <p className="border border-[#f0cfcf] bg-[#fff5f5] px-4 py-3 text-sm text-[var(--danger)]">
          FastAPI unreachable at <code>API_BASE_URL</code>: {healthError}. Start{" "}
          <code>./start.sh</code> in the bot project.
        </p>
      ) : null}
      {usersError ? (
        <p className="border border-[#f0cfcf] bg-[#fff5f5] px-4 py-3 text-sm text-[var(--danger)]">
          Admin call failed: {usersError}
        </p>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Customers", value: String(users.length) },
          { label: "Active plans", value: String(active) },
          { label: "Verified channels", value: String(verified) },
          { label: "Awaiting payment", value: String(pendingPay) },
        ].map((s) => (
          <div
            key={s.label}
            className="border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-5"
          >
            <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
              {s.label}
            </p>
            <p className="mt-2 font-display text-3xl">{s.value}</p>
          </div>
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
              <dd>@{bot?.bot?.username || "—"}</dd>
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
          <h2 className="font-display text-xl">Quick links</h2>
          <ul className="mt-4 space-y-3 text-sm">
            <li>
              <Link className="text-[var(--accent)] underline-offset-2 hover:underline" href="/users">
                Browse customers →
              </Link>
            </li>
            <li>
              <Link
                className="text-[var(--accent)] underline-offset-2 hover:underline"
                href="/channels"
              >
                Manage channels / revoke →
              </Link>
            </li>
            <li className="text-[var(--muted)]">
              FastAPI live feed:{" "}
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
