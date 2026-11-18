export default function ConsoleLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div>
        <div className="h-8 w-48 bg-[var(--line)]/70" />
        <div className="mt-3 h-4 w-80 max-w-full bg-[var(--line)]/50" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 border border-[var(--line)] bg-[var(--bg-elevated)]" />
        ))}
      </div>
      <div className="h-64 border border-[var(--line)] bg-[var(--bg-elevated)]" />
    </div>
  );
}
