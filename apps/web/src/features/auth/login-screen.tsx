"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { login } from "../../lib/api-client";
import { storeSession } from "../../lib/auth";
import { ButterflyScene } from "./butterfly-scene";

const seedAccounts = [
  { email: "admin@similiaria.local", password: "admin123", role: "admin" },
  { email: "reviewer@similiaria.local", password: "reviewer123", role: "reviewer" },
  { email: "client@similiaria.local", password: "client123", role: "client" }
];

export function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState(seedAccounts[0].email);
  const [password, setPassword] = useState(seedAccounts[0].password);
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
    <main className="min-h-screen overflow-hidden bg-surface-cream px-6 py-10 text-ink-charcoal">
      <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative isolate min-h-[540px] overflow-hidden rounded-[32px] border border-border-muted bg-white/80 p-8 shadow-panel">
          <ButterflyScene />
          <div className="relative z-10">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-bordeaux-soft">Autenticacao SimilarIA</p>
            <h1 className="mt-3 max-w-lg font-serif text-5xl leading-tight text-bordeaux">Acesso editorial e operacional.</h1>
            <p className="mt-4 max-w-xl text-sm leading-8 text-ink-charcoal/75">
              A Parte 4 usa os usuarios seed da Parte 3 para acionar a fila editorial, criar laudos, anexar PDF e executar a revisao.
            </p>
            <div className="mt-8 grid max-w-xl gap-3">
              {seedAccounts.map((account) => (
                <button
                  key={account.email}
                  className="flex items-center justify-between rounded-[24px] border border-border-muted bg-surface-warm/85 px-4 py-4 text-left backdrop-blur-sm hover:bg-white"
                  onClick={() => {
                    setEmail(account.email);
                    setPassword(account.password);
                  }}
                  type="button"
                >
                  <span>
                    <span className="block font-semibold text-ink-charcoal">{account.email}</span>
                    <span className="block text-xs uppercase tracking-[0.14em] text-bordeaux-soft">{account.role}</span>
                  </span>
                  <span className="rounded-full border border-bordeaux px-3 py-1 text-xs font-semibold text-bordeaux">Usar</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="rounded-[32px] border border-border-muted bg-white p-8 shadow-panel">
          <form className="space-y-5" onSubmit={handleSubmit}>
            <div>
              <label className="text-sm font-semibold">Email</label>
              <input className="mt-2 w-full rounded-2xl border border-border-muted px-4 py-3 text-sm" onChange={(event) => setEmail(event.target.value)} value={email} />
            </div>
            <div>
              <label className="text-sm font-semibold">Senha</label>
              <input className="mt-2 w-full rounded-2xl border border-border-muted px-4 py-3 text-sm" onChange={(event) => setPassword(event.target.value)} type="password" value={password} />
            </div>
            {error ? <p className="rounded-2xl border border-danger-wine/20 bg-danger-wine/10 px-4 py-3 text-sm text-danger-wine">{error}</p> : null}
            <button className="w-full rounded-full bg-bordeaux px-6 py-3 text-sm font-semibold text-white" disabled={submitting} type="submit">
              {submitting ? "Entrando..." : "Entrar"}
            </button>
            <Link className="block text-center text-sm font-semibold text-bordeaux hover:underline" href="/signup">
              Criar uma conta comum
            </Link>
          </form>
        </section>
      </div>
    </main>
  );
}
