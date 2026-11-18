import { fetchChannels, ApiError } from "@/lib/api";
import { StatusPill, channelTone } from "@/components/StatusPill";
import { RevokeButton } from "@/components/RevokeButton";

export const dynamic = "force-dynamic";

export default async function ChannelsPage() {
  let error: string | null = null;
  const channels = await fetchChannels().catch((e) => {
    error = e instanceof ApiError ? e.message : "Failed to load";
    return [];
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl tracking-tight">Channels</h1>
        <p className="mt-1 text-[var(--muted)]">
          Linked Telegram channels. Revoke clears access and asks the bot to leave.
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
              <th className="px-4 py-3 font-medium">Channel</th>
              <th className="px-4 py-3 font-medium">Owner</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {channels.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-[var(--muted)]">
                  No channels linked yet.
                </td>
              </tr>
            ) : (
              channels.map((ch, idx) => (
                <tr
                  key={`${ch.telegram_id}-${ch.username || ch.chat_id || idx}`}
                  className="border-b border-[var(--line)] last:border-0"
                >
                  <td className="px-4 py-3 align-top">
                    <div className="font-medium">
                      {ch.username ? `@${ch.username}` : ch.title || "—"}
                    </div>
                    <div className="text-[var(--muted)]">
                      {ch.chat_id != null ? ch.chat_id : "no chat_id yet"}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    {ch.owner_username ? `@${ch.owner_username}` : ch.telegram_id}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <StatusPill
                      value={ch.status || "—"}
                      tone={channelTone(ch.status)}
                    />
                    {ch.allowed_now ? (
                      <div className="mt-1 text-xs text-[var(--ok)]">allowed now</div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 align-top">
                    {ch.selected_plan || "—"}
                    <div className="text-[var(--muted)]">{ch.plan_status || ""}</div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    {ch.chat_id != null ? (
                      <RevokeButton chatId={Number(ch.chat_id)} />
                    ) : (
                      <span className="text-xs text-[var(--muted)]">Verify first</span>
                    )}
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
