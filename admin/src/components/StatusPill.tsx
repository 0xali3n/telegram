export function StatusPill({
  value,
  tone = "neutral",
}: {
  value: string;
  tone?: "ok" | "warn" | "danger" | "neutral";
}) {
  const styles = {
    ok: "bg-[var(--accent-soft)] text-[var(--ok)]",
    warn: "bg-[#f6e8d4] text-[var(--warn)]",
    danger: "bg-[#f6dede] text-[var(--danger)]",
    neutral: "bg-[#e7ebe7] text-[var(--muted)]",
  }[tone];
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${styles}`}
    >
      {value}
    </span>
  );
}

export function planTone(status?: string | null) {
  if (status === "active") return "ok" as const;
  if (status === "pending_payment") return "warn" as const;
  if (status === "expired") return "danger" as const;
  return "neutral" as const;
}

export function daysTone(days?: number | null) {
  if (days == null) return "neutral" as const;
  if (days <= 0) return "danger" as const;
  if (days <= 5) return "warn" as const;
  return "ok" as const;
}

export function channelTone(status?: string | null) {
  if (status === "verified") return "ok" as const;
  if (status === "pending" || status === "paused") return "warn" as const;
  if (status === "revoked") return "danger" as const;
  return "neutral" as const;
}
