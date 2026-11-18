import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
      <p className="font-display text-3xl tracking-tight text-[var(--ink)]">
        Ind Protection
      </p>
      <p className="mt-1 text-sm text-[var(--muted)]">Sign in to continue</p>
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
