import { fetchUsers, ApiError } from "@/lib/api";
import { StatusPill, planTone, channelTone } from "@/components/StatusPill";

export const dynamic = "force-dynamic";

function prettyDate(value?: string | null) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return value.slice(0, 10);
  }
}

export default async function UsersPage() {
  let error: string | null = null;
  const users = await fetchUsers().catch((e) => {
    error = e instanceof ApiError ? e.message : "Failed to load";
    return [];
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl tracking-tight">Customers</h1>
        <p className="mt-1 text-[var(--muted)]">
          One row per Telegram user from Supabase <code>users</code>.
        </p>
      </div>

      {error ? (
        <p className="border border-[#f0cfcf] bg-[#fff5f5] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      <div className="overflow-x-auto border border-[var(--line)] bg-[var(--bg-elevated)]">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
            <tr>
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Payment</th>
              <th className="px-4 py-3 font-medium">Channel</th>
              <th className="px-4 py-3 font-medium">Updated</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-[var(--muted)]">
                  No customers yet. Someone must /start the bot.
                </td>
              </tr>
            ) : (
              users.map((u) => (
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
                    <div>
                      {u.payment_status || "—"}
                      {u.payment_amount != null ? ` · ₹${u.payment_amount}` : ""}
                    </div>
                    <div className="text-[var(--muted)]">{prettyDate(u.paid_at)}</div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div>
                      {u.channel_username ? `@${u.channel_username}` : "—"}
                    </div>
                    <div className="mt-1">
                      <StatusPill
                        value={u.channel_status || "none"}
                        tone={channelTone(u.channel_status)}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top text-[var(--muted)]">
                    {prettyDate(u.updated_at)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
