"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { login } from "../../lib/api-client";
import { storeSession } from "../../lib/auth";
import { AuthFrame, authButton, authInput } from "./auth-frame";

const seedAccounts = process.env.NODE_ENV === "production" ? [] : [
  { email: "admin@similiaria.local", password: "admin123", role: "admin" },
  { email: "reviewer@similiaria.local", password: "reviewer123", role: "reviewer" },
  { email: "client@similiaria.local", password: "client123", role: "client" }
];

export function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const result = await login(email, password);
      storeSession(result.session.token, result.user);
      const params = new URLSearchParams(window.location.search);
      const query = params.has("q") ? (params.get("q") ?? "").slice(0, 1000) : null;
      router.push(query !== null
        ? `/search?q=${encodeURIComponent(query)}`
        : result.user.role === "client" ? "/search" : "/admin/reports");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Falha ao autenticar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthFrame title="Entrar na SimilarIA" description="Acesse sua conta para consultar laudos e trabalhar no CRM do escritório, quando disponível.">
      <form className="space-y-4" onSubmit={handleSubmit}>
        <label className="block text-sm font-semibold">
          E-mail
          <input className={authInput} autoComplete="username" name="email" type="email" required maxLength={190} onChange={(event) => setEmail(event.target.value)} value={email} />
        </label>
        <label className="block text-sm font-semibold">
          Senha
          <input className={authInput} autoComplete="current-password" name="password" type="password" required maxLength={200} onChange={(event) => setPassword(event.target.value)} value={password} />
        </label>
        {error && <p role="alert" className="text-sm leading-6 text-danger-wine">{error}</p>}
        <button className={authButton} disabled={submitting} type="submit">
          {submitting ? "Entrando…" : "Entrar"}
        </button>
      </form>
      <p className="mt-6 text-sm text-ink-charcoal/80">Ainda não tem conta?{" "}
        <Link className="font-semibold text-bordeaux underline underline-offset-2" href="/signup">Crie uma conta</Link>
      </p>
      {seedAccounts.length > 0 && (
        <details className="mt-6 border-t border-border-muted pt-4 text-sm">
          <summary className="cursor-pointer font-semibold text-bordeaux">Contas de teste locais</summary>
          <ul className="mt-2 grid gap-1">
            {seedAccounts.map((account) => <li key={account.email}>
              <button className="min-h-10 px-1 text-left text-bordeaux underline" type="button" onClick={() => {
                setEmail(account.email);
                setPassword(account.password);
              }}>{account.email}</button>
            </li>)}
          </ul>
        </details>
      )}
    </AuthFrame>
  );
}
