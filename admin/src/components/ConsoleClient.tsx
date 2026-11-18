"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ChannelRow, Overview, PendingPayment, UserRow } from "@/lib/types";
import { StatusPill, planTone, channelTone } from "@/components/StatusPill";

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

async function post(path: string) {
  const res = await fetch(path, { method: "POST" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.detail || "Failed");
  return data;
}

export function ConsoleClient({
  overview,
}: {
  overview: Overview;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pay = overview.payment_settings;
  const [address, setAddress] = useState(pay?.trc20_address || "");
  const [network, setNetwork] = useState(pay?.network_label || "USDT · TRC20");
  const [customQr, setCustomQr] = useState(pay?.qr_image_url || "");

  useEffect(() => {
    if (!pay) return;
    setAddress(pay.trc20_address || "");
    setNetwork(pay.network_label || "USDT · TRC20");
    setCustomQr(pay.qr_image_url || "");
  }, [pay?.trc20_address, pay?.network_label, pay?.qr_image_url, pay?.updated_at]);

  const payments = overview.pending_payments || [];
  const channels = overview.channels || [];
  const users = overview.users || [];

  const filteredUsers = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return users.slice(0, 40);
    return users
      .filter((u) => {
        const hay = `${u.first_name || ""} ${u.username || ""} ${u.telegram_id} ${u.channel_username || ""}`.toLowerCase();
        return hay.includes(needle);
      })
      .slice(0, 40);
  }, [users, q]);

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Action failed");
    }
    setBusy(null);
  }

  async function saveWallet() {
    setBusy("wallet");
    setError(null);
    try {
      const res = await fetch("/api/payment-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trc20_address: address,
          network_label: network,
          qr_image_url: customQr.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.detail || "Save failed");
      router.refresh();
    } catch (e: any) {
      setError(e?.message || "Could not save wallet");
    }
    setBusy(null);
  }

  return (
    <div className="space-y-8">
      {error ? (
        <p className="border border-[#f0cfcf] bg-[#fff5f5] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      <section className="space-y-3">
        <div>
          <h2 className="font-display text-xl">Payment wallet</h2>
          <p className="text-sm text-[var(--muted)]">
            Stored in Supabase. QR auto-generates from the address (optional custom image URL).
          </p>
        </div>
        <div className="grid gap-4 border border-[var(--line)] bg-[var(--bg-elevated)] p-4 lg:grid-cols-[1fr_180px]">
          <div className="space-y-3">
            <label className="block text-sm">
              Network label
              <input
                value={network}
                onChange={(e) => setNetwork(e.target.value)}
                className="mt-1 w-full border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none ring-[var(--accent)] focus:ring-2"
              />
            </label>
            <label className="block text-sm">
              USDT TRC20 address
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                spellCheck={false}
                className="mt-1 w-full border border-[var(--line)] bg-white px-3 py-2 font-mono text-sm outline-none ring-[var(--accent)] focus:ring-2"
              />
            </label>
            <label className="block text-sm">
              Custom QR image URL <span className="text-[var(--muted)]">(optional)</span>
              <input
                value={customQr}
                onChange={(e) => setCustomQr(e.target.value)}
                placeholder="Leave empty to auto-generate"
                className="mt-1 w-full border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none ring-[var(--accent)] focus:ring-2"
              />
            </label>
            <button
              type="button"
              disabled={busy === "wallet" || address.trim().length < 20}
              onClick={saveWallet}
              className="bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {busy === "wallet" ? "Saving…" : "Save wallet"}
            </button>
          </div>
          <div className="flex flex-col items-center justify-center gap-2 border border-[var(--line)] bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={
                customQr.trim() ||
                pay?.qr_url ||
                `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(address || "wallet")}`
              }
              alt="Payment QR preview"
              className="h-36 w-36 object-contain"
            />
            <p className="text-center text-[10px] text-[var(--muted)]">Live preview</p>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl">Payments to approve</h2>
            <p className="text-sm text-[var(--muted)]">
              Customer paid USDT TRC20 → verify wallet → approve unlocks the bot.
            </p>
          </div>
          <span className="text-sm text-[var(--muted)]">{payments.length} waiting</span>
        </div>
        <div className="border border-[var(--line)] bg-[var(--bg-elevated)]">
          {payments.length === 0 ? (
            <p className="px-4 py-6 text-sm text-[var(--muted)]">No pending payments.</p>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {payments.map((p: PendingPayment) => (
                <li
                  key={p.telegram_id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div>
                    <div className="font-medium">
                      {p.first_name || "—"}{" "}
                      <span className="text-[var(--muted)]">
                        {p.username ? `@${p.username}` : p.telegram_id}
                      </span>
                    </div>
                    <div className="text-[var(--muted)]">
                      {p.channel_username ? `@${p.channel_username}` : "no channel"} ·{" "}
                      {p.selected_plan || "—"} · ₹{p.payment_amount ?? "—"} ·{" "}
                      {prettyDate(p.updated_at)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy === `pay-${p.telegram_id}`}
                    onClick={() =>
                      run(`pay-${p.telegram_id}`, () =>
                        post(`/api/users/${p.telegram_id}/mark-paid`)
                      )
                    }
                    className="bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                  >
                    {busy === `pay-${p.telegram_id}` ? "…" : "Approve payment"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-display text-xl">Channels</h2>
          <p className="text-sm text-[var(--muted)]">
            Pause stops automation. Remove revokes access and leaves the channel.
          </p>
        </div>
        <div className="overflow-x-auto border border-[var(--line)] bg-[var(--bg-elevated)]">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[var(--line)] text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
              <tr>
                <th className="px-4 py-3 font-medium">Channel</th>
                <th className="px-4 py-3 font-medium">Owner</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Controls</th>
              </tr>
            </thead>
            <tbody>
              {channels.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-[var(--muted)]">
                    No channels linked.
                  </td>
                </tr>
              ) : (
                channels.map((ch: ChannelRow, idx) => {
                  const id = ch.chat_id;
                  const key = `${ch.telegram_id}-${ch.username || id || idx}`;
                  const paused = Boolean(ch.paused) || ch.status === "paused";
                  return (
                    <tr key={key} className="border-b border-[var(--line)] last:border-0">
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium">
                          {ch.username ? `@${ch.username}` : ch.title || "—"}
                        </div>
                        <div className="text-[var(--muted)]">
                          {id != null ? id : "awaiting chat id"}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        {ch.owner_username ? `@${ch.owner_username}` : ch.telegram_id}
                        <div className="text-[var(--muted)]">{ch.selected_plan || ""}</div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <StatusPill
                          value={paused ? "paused" : ch.status || "—"}
                          tone={paused ? "warn" : channelTone(ch.status)}
                        />
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap justify-end gap-2">
                          {id != null ? (
                            <>
                              <button
                                type="button"
                                disabled={!!busy}
                                onClick={() =>
                                  run(`pause-${id}`, () =>
                                    post(
                                      `/api/channels/${id}/${paused ? "resume" : "pause"}`
                                    )
                                  )
                                }
                                className="border border-[var(--line)] px-2.5 py-1 text-xs hover:bg-[var(--accent-soft)] disabled:opacity-50"
                              >
                                {paused ? "Play" : "Pause"}
                              </button>
                              <button
                                type="button"
                                disabled={!!busy}
                                onClick={() => {
                                  if (!confirm(`Remove bot from channel ${id}?`)) return;
                                  run(`rm-${id}`, () =>
                                    post(`/api/channels/${id}/revoke`)
                                  );
                                }}
                                className="border border-[var(--danger)] px-2.5 py-1 text-xs text-[var(--danger)] hover:bg-[#fff5f5] disabled:opacity-50"
                              >
                                Remove
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-[var(--muted)]">Verify first</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl">Customers</h2>
            <p className="text-sm text-[var(--muted)]">Search and approve if needed.</p>
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search…"
            className="w-full max-w-xs border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none ring-[var(--accent)] focus:ring-2 sm:w-56"
          />
        </div>
        <div className="overflow-x-auto border border-[var(--line)] bg-[var(--bg-elevated)]">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[var(--line)] text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
              <tr>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium">Payment</th>
                <th className="px-4 py-3 font-medium">Channel</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-[var(--muted)]">
                    No customers.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u: UserRow) => (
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
                        <StatusPill value={u.plan_status || "none"} tone={planTone(u.plan_status)} />
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      {u.payment_status || "—"}
                      {u.payment_amount != null ? ` · ₹${u.payment_amount}` : ""}
                    </td>
                    <td className="px-4 py-3 align-top">
                      {u.channel_username ? `@${u.channel_username}` : "—"}
                    </td>
                    <td className="px-4 py-3 align-top text-right">
                      {u.payment_status === "pending" ? (
                        <button
                          type="button"
                          disabled={!!busy}
                          onClick={() =>
                            run(`u-${u.telegram_id}`, () =>
                              post(`/api/users/${u.telegram_id}/mark-paid`)
                            )
                          }
                          className="border border-[var(--accent)] px-2.5 py-1 text-xs text-[var(--accent)] disabled:opacity-50"
                        >
                          Approve
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--muted)]">—</span>
                      )}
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
