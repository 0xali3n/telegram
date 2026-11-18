import { fetchUsers, ApiError } from "@/lib/api";
import { UsersTable } from "@/components/UsersTable";

export const dynamic = "force-dynamic";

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
          Telegram accounts from Supabase. Mark paid when you confirm a transfer.
        </p>
      </div>

      {error ? (
        <p className="border border-[#f0cfcf] bg-[#fff5f5] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      {users.length === 0 && !error ? (
        <p className="border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-8 text-[var(--muted)]">
          No customers yet. Someone must /start the bot.
        </p>
      ) : (
        <UsersTable users={users} />
      )}
    </div>
  );
}
