"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function RevokeButton({ chatId }: { chatId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onRevoke() {
    if (!confirm(`Revoke channel ${chatId} and make the bot leave?`)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/channels/${chatId}/revoke`, { method: "POST" });
      const data = await res.json();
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

  return (
    <div className="text-right">
      <button
        type="button"
        disabled={busy}
        onClick={onRevoke}
        className="border border-[var(--danger)] px-3 py-1.5 text-xs font-medium text-[var(--danger)] hover:bg-[#fff5f5] disabled:opacity-50"
      >
        {busy ? "…" : "Revoke"}
      </button>
      {error ? <p className="mt-1 text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
