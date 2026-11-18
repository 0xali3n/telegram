import Link from "next/link";
import { fetchIncoming, fetchHealth, ApiError } from "@/lib/api";
import { StatusPill } from "@/components/StatusPill";

export const dynamic = "force-dynamic";

export default async function ActivityPage() {
  let error: string | null = null;
  const [health, feed] = await Promise.all([
    fetchHealth().catch(() => null),
    fetchIncoming(50).catch((e) => {
      error = e instanceof ApiError ? e.message : "Failed to load feed";
      return { items: [] as any[], poller: null };
    }),
  ]);

  const items = feed?.items || [];
  const poller = feed?.poller || health?.poller;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl tracking-tight">Activity</h1>
          <p className="mt-1 text-[var(--muted)]">
            Recent Telegram messages the API has seen (local buffer).
          </p>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <StatusPill
            value={poller?.running ? "poller on" : "poller off"}
            tone={poller?.running ? "ok" : "danger"}
          />
          <a
            href="http://127.0.0.1:8000/live"
            target="_blank"
            rel="noreferrer"
            className="text-[var(--accent)] underline-offset-2 hover:underline"
          >
            Open live SSE →
          </a>
        </div>
      </div>

      {error ? (
        <p className="border border-[#f0cfcf] bg-[#fff5f5] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { label: "Updates", value: poller?.updates_seen ?? 0 },
          { label: "Echoed", value: poller?.echoed ?? 0 },
          { label: "Deleted", value: poller?.deleted ?? 0 },
          { label: "Joins allowed", value: poller?.allowed_joins ?? 0 },
        ].map((s) => (
          <div key={s.label} className="border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-3">
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">{s.label}</p>
            <p className="mt-1 font-display text-2xl">{String(s.value)}</p>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        {items.length === 0 ? (
          <p className="border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-8 text-[var(--muted)]">
            No messages buffered yet. Post in a connected channel or DM the bot.
          </p>
        ) : (
          items.map((it: any, idx: number) => (
            <article
              key={`${it.update_id || idx}`}
              className="border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-3"
            >
              <header className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
                <strong className="text-[var(--ink)]">{it.chat_title || "—"}</strong>
                <span>{it.from_name || "—"}</span>
                <span>{it.kind || "—"}</span>
                <span>{it.received_at || ""}</span>
              </header>
              <pre className="whitespace-pre-wrap break-words font-sans text-sm">
                {(it.text || "").trim() || "(no text)"}
              </pre>
            </article>
          ))
        )}
      </div>

      <p className="text-sm text-[var(--muted)]">
        <Link href="/dashboard" className="text-[var(--accent)] hover:underline">
          ← Overview
        </Link>
      </p>
    </div>
  );
}
