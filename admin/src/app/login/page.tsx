import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
      <p className="font-display text-4xl tracking-tight text-[var(--ink)]">
        Ind Protection
      </p>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Operator sign-in for the admin console.
      </p>
      <Suspense
        fallback={
          <div className="mt-8 h-48 animate-pulse border border-[var(--line)] bg-[var(--bg-elevated)]" />
        }
      >
        <LoginForm />
      </Suspense>
      <p className="mt-6 text-xs text-[var(--muted)]">
        Default local seed: <code>admin</code> / <code>admin</code>
      </p>
    </div>
  );
}
