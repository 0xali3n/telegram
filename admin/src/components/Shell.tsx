"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

const NAV = [{ href: "/dashboard", label: "Console" }];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[var(--bg-elevated)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5">
          <Link href="/dashboard" className="min-w-0">
            <p className="font-display text-xl tracking-tight text-[var(--ink)]">
              Ind Protection
            </p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
              Operator console
            </p>
          </Link>
          <nav className="flex flex-wrap items-center gap-1">
            {NAV.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    startTransition(() => router.push(item.href));
                  }}
                  className={`rounded-md px-3 py-2 text-sm transition ${
                    active
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--ink)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <a
              href="http://127.0.0.1:8000/live"
              target="_blank"
              rel="noreferrer"
              className="rounded-md px-3 py-2 text-sm text-[var(--muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--ink)]"
            >
              Live
            </a>
            <button
              type="button"
              onClick={logout}
              className="ml-2 rounded-md px-3 py-2 text-sm text-[var(--muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--ink)]"
            >
              Sign out
            </button>
          </nav>
        </div>
        {pending ? (
          <div className="h-0.5 w-full overflow-hidden bg-[var(--line)]">
            <div className="h-full w-1/3 animate-[navpulse_0.9s_ease-in-out_infinite] bg-[var(--accent)]" />
          </div>
        ) : (
          <div className="h-0.5" />
        )}
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
