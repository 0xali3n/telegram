import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-12">
      <p className="font-display text-4xl tracking-tight text-[var(--ink)]">
        Ind Protection
      </p>
      <p className="mt-2 text-[var(--muted)]">
        Operator sign-in. Paste the same <code className="text-[var(--ink)]">ADMIN_API_TOKEN</code>{" "}
        from the FastAPI <code className="text-[var(--ink)]">.env</code>. Token stays in an
        httpOnly cookie — never sent to Supabase from the browser.
      </p>
      <Suspense fallback={<p className="mt-8 text-sm text-[var(--muted)]">Loading…</p>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
