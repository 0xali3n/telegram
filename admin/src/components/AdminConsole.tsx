"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatShortDate } from "@/lib/plan";
import { CUSTOM_PLAN, PLANS } from "@/lib/brand";

type Order = {
  public_id: string;
  full_name?: string;
  telegram_id: string | number;
  plan_label?: string;
  expected_amount_usdt?: number | string;
  channels?: string[];
  submitted_at?: string | null;
};

type User = {
  telegram_id: number;
  username?: string | null;
  first_name?: string | null;
  selected_plan?: string | null;
  plan_status?: string | null;
  payment_status?: string | null;
  plan_expires_at?: string | null;
  channel_username?: string | null;
  channel_title?: string | null;
  days_remaining?: number | null;
  portal_username?: string | null;
};

type Overview = {
  bot?: { username?: string };
  poller?: { running?: boolean };
  stats?: Record<string, number>;
  pending_orders?: Order[];
  pending_payments?: User[];
  users?: User[];
  channels?: Array<Record<string, unknown>>;
};

function planName(code?: string | null) {
  const all = [...PLANS, CUSTOM_PLAN];
  return all.find((p) => p.code === code)?.name || code || "—";
}

function statusTone(status?: string | null) {
  const s = String(status || "").toLowerCase();
  if (s === "active") return "text-accent";
  if (s === "blocked") return "text-danger";
  if (s === "expired") return "text-ink-faint";
  return "text-ink-soft";
}

export function AdminConsole({ overview }: { overview: Overview }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const orders = overview.pending_orders || [];
  const users = overview.users || [];

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return users.slice(0, 80);
    return users
      .filter((u) =>
        `${u.first_name || ""} ${u.username || ""} ${u.telegram_id} ${u.portal_username || ""}`
          .toLowerCase()
          .includes(needle),
      )
      .slice(0, 80);
  }, [users, q]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      setBusy(null);
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Action failed");
      setBusy(null);
    }
  }

  async function approveOrder(publicId: string) {
    const res = await fetch(`/api/orders/${encodeURIComponent(publicId)}/approve`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Approve failed");
  }

  async function declineOrder(publicId: string) {
    const res = await fetch(`/api/orders/${encodeURIComponent(publicId)}/decline`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Decline failed");
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const stats = overview.stats || {};

  return (
    <div className="space-y-5 sm:space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <p className="text-[13px] text-ink-soft sm:text-sm">
          Bot @{overview.bot?.username || "—"} ·{" "}
          {overview.poller?.running ? "online" : "offline"}
        </p>
        <button
          type="button"
          onClick={logout}
          className="rounded-full border border-line px-3 py-2 text-[13px] text-ink-soft sm:px-4 sm:text-sm"
        >
          Sign out
        </button>
      </div>

      {error ? (
        <p className="rounded-xl border border-danger-soft bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <section className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-5">
        {[
          { label: "Customers", value: stats.customers ?? users.length },
          { label: "Active", value: stats.active_plans ?? 0 },
          { label: "Pay review", value: stats.pending_payment ?? 0 },
          { label: "Web orders", value: stats.pending_orders ?? orders.length },
          { label: "Channels", value: stats.verified_channels ?? 0 },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-line bg-white px-3 py-3 sm:px-4 sm:py-4"
          >
            <p className="text-[9px] uppercase tracking-[0.14em] text-ink-faint sm:text-[10px]">
              {s.label}
            </p>
            <p className="font-display mt-1 text-xl font-semibold sm:text-2xl">{s.value}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-2 sm:gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold sm:text-xl">Approve payments</h2>
            <p className="text-[13px] text-ink-soft sm:text-sm">Confirm USDT, then send portal login.</p>
          </div>
          <span className="text-sm text-ink-faint">{orders.length}</span>
        </div>
        <ul className="mt-4 divide-y divide-line">
          {orders.length === 0 ? (
            <li className="py-6 text-sm text-ink-soft">No orders waiting.</li>
          ) : (
            orders.map((o, i) => (
              <li
                key={o.public_id}
                className={`flex flex-wrap items-center justify-between gap-3 px-2 py-3 text-sm ${
                  i % 2 === 1 ? "bg-bg/80" : "bg-white"
                }`}
              >
                <div>
                  <p className="font-medium text-ink">
                    {o.full_name || "Customer"}
                    {/^\d+$/.test(String(o.telegram_id))
                      ? ""
                      : ` · @${String(o.telegram_id).replace(/^@/, "")}`}
                  </p>
                  <p className="text-xs text-ink-faint">
                    {o.plan_label} · {o.expected_amount_usdt} USDT ·{" "}
                    {formatShortDate(o.submitted_at)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy === `d:${o.public_id}` || busy === o.public_id}
                    onClick={() => run(`d:${o.public_id}`, () => declineOrder(o.public_id))}
                    className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink-soft disabled:opacity-60"
                  >
                    {busy === `d:${o.public_id}` ? "…" : "Decline"}
                  </button>
                  <button
                    type="button"
                    disabled={busy === o.public_id || busy === `d:${o.public_id}`}
                    onClick={() => run(o.public_id, () => approveOrder(o.public_id))}
                    className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {busy === o.public_id ? "Approving…" : "Approve"}
                  </button>
                </div>
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
          <div>
            <h2 className="font-display text-lg font-semibold sm:text-xl">Customers</h2>
            <p className="text-[13px] text-ink-soft sm:text-sm">Tap a row for full details.</p>
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search…"
            className="w-full rounded-full border border-line bg-bg px-4 py-2 text-sm outline-none ring-accent focus:ring-2 sm:w-auto"
          />
        </div>

        {/* Mobile cards */}
        <ul className="md:hidden">
          {filtered.length === 0 ? (
            <li className="px-4 py-8 text-sm text-ink-soft">No customers yet.</li>
          ) : (
            filtered.map((u, i) => (
              <li key={u.telegram_id}>
                <Link
                  href={`/users/${u.telegram_id}`}
                  className={`block px-4 py-3.5 transition active:bg-accent-soft/50 ${
                    i % 2 === 1 ? "bg-bg/70" : "bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{u.first_name || "User"}</p>
                      <p className="text-xs text-ink-faint">
                        {u.username ? `@${u.username}` : `ID ${u.telegram_id}`} ·{" "}
                        {planName(u.selected_plan)}
                      </p>
                      <p className={`mt-0.5 text-xs font-medium capitalize ${statusTone(u.plan_status)}`}>
                        {u.plan_status || "—"}
                        {u.portal_username ? ` · ${u.portal_username}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white">
                      Open
                    </span>
                  </div>
                </Link>
              </li>
            ))
          )}
        </ul>

        {/* Desktop table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-bg/60 text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                <th className="px-5 py-3 font-semibold">Customer</th>
                <th className="px-3 py-3 font-semibold">Plan</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Portal</th>
                <th className="px-5 py-3 font-semibold text-right"> </th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-ink-soft">
                    No customers yet.
                  </td>
                </tr>
              ) : (
                filtered.map((u, i) => (
                  <tr
                    key={u.telegram_id}
                    onClick={() => router.push(`/users/${u.telegram_id}`)}
                    className={`cursor-pointer border-b border-line/70 transition hover:bg-accent-soft/40 ${
                      i % 2 === 1 ? "bg-bg/70" : "bg-white"
                    }`}
                  >
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-ink">{u.first_name || "User"}</p>
                      <p className="text-xs text-ink-faint">
                        {u.username ? `@${u.username}` : `ID ${u.telegram_id}`}
                      </p>
                    </td>
                    <td className="px-3 py-3.5 text-ink-soft">{planName(u.selected_plan)}</td>
                    <td className={`px-3 py-3.5 font-medium capitalize ${statusTone(u.plan_status)}`}>
                      {u.plan_status || "—"}
                    </td>
                    <td className="px-3 py-3.5 font-mono text-xs text-accent">
                      {u.portal_username || "—"}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        href={`/users/${u.telegram_id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
