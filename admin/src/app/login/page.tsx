import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-12">
      <p className="font-display text-4xl tracking-tight text-[var(--ink)]">
        Ind Protection
      </p>
      <p className="mt-2 text-[var(--muted)]">
        Operator sign-in. Username and password are stored hashed in Supabase{" "}
        <code className="text-[var(--ink)]">operators</code> — not in the customers table.
      </p>
      <Suspense fallback={<p className="mt-8 text-sm text-[var(--muted)]">Loading…</p>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
