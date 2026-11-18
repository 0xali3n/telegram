"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function MarkPaidButton({
  telegramId,
  disabled,
}: {
  telegramId: number;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onMark() {
    if (!confirm(`Mark Telegram user ${telegramId} as paid?`)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/users/${telegramId}/mark-paid`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed");
        setBusy(false);
        return;
      }
      router.refresh();
    } catch {
      setError("Network error");
    }
    setBusy(false);
  }

  if (disabled) return <span className="text-xs text-[var(--muted)]">—</span>;

  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={onMark}
        className="border border-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
      >
        {busy ? "…" : "Mark paid"}
      </button>
      {error ? <p className="mt-1 text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
