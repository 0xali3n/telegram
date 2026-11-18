"use client";

import { useMemo, useState } from "react";
import type { UserRow } from "@/lib/types";
import { StatusPill, planTone, channelTone, daysTone } from "@/components/StatusPill";
import { MarkPaidButton } from "@/components/MarkPaidButton";

function prettyDate(value?: string | null) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return String(value).slice(0, 10);
  }
}

function daysLabel(days?: number | null) {
  if (days == null) return "—";
  if (days <= 0) return "expired";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

export function UsersTable({ users }: { users: UserRow[] }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "pending" | "none">("all");

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === "active" && u.plan_status !== "active") return false;
      if (filter === "pending" && u.plan_status !== "pending_payment") return false;
      if (filter === "none" && u.plan_status && u.plan_status !== "none") return false;
      if (!needle) return true;
      const hay = `${u.first_name || ""} ${u.username || ""} ${u.telegram_id} ${u.channel_username || ""} ${u.selected_plan || ""}`.toLowerCase();
      return hay.includes(needle);
    });
  }, [users, q, filter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, @user, channel…"
          className="min-w-[220px] flex-1 border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none ring-[var(--accent)] focus:ring-2"
        />
        <div className="flex gap-1 text-xs">
          {(
            [
              ["all", "All"],
              ["active", "Active"],
              ["pending", "Awaiting pay"],
              ["none", "No plan"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-2 ${
                filter === id
                  ? "bg-[var(--accent)] text-white"
                  : "border border-[var(--line)] text-[var(--muted)] hover:bg-[var(--accent-soft)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto border border-[var(--line)] bg-[var(--bg-elevated)]">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
            <tr>
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Period</th>
              <th className="px-4 py-3 font-medium">Payment</th>
              <th className="px-4 py-3 font-medium">Channel</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-[var(--muted)]">
                  No matching customers.
                </td>
              </tr>
            ) : (
              filtered.map((u) => (
                <tr key={u.telegram_id} className="border-b border-[var(--line)] last:border-0">
                  <td className="px-4 py-3 align-top">
                    <div className="font-medium">{u.first_name || "—"}</div>
                    <div className="text-[var(--muted)]">
                      {u.username ? `@${u.username}` : u.telegram_id}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div>{u.selected_plan || "—"}</div>
                    <div className="mt-1">
                      <StatusPill
                        value={u.plan_status || "none"}
                        tone={planTone(u.plan_status)}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="text-[var(--muted)]">
                      {prettyDate(u.plan_started_at)} → {prettyDate(u.plan_expires_at)}
                    </div>
                    <div className="mt-1">
                      <StatusPill
                        value={daysLabel(u.days_remaining)}
                        tone={daysTone(u.days_remaining)}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div>
                      {u.payment_status || "—"}
                      {u.payment_amount != null ? ` · ₹${u.payment_amount}` : ""}
                    </div>
                    <div className="text-[var(--muted)]">{prettyDate(u.paid_at)}</div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div>{u.channel_username ? `@${u.channel_username}` : "—"}</div>
                    <div className="mt-1">
                      <StatusPill
                        value={u.channel_status || "none"}
                        tone={channelTone(u.channel_status)}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top text-right">
                    <MarkPaidButton
                      telegramId={u.telegram_id}
                      disabled={u.payment_status !== "pending" || !u.selected_plan}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[var(--muted)]">
        Showing {filtered.length} of {users.length}
      </p>
    </div>
  );
}
