"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signup } from "../../lib/api-client";
import { storeSession } from "../../lib/auth";

export function SignupScreen() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const result = await signup(name, email, password);
      if (result.session && result.user) {
        storeSession(result.session.token, result.user);
        router.push("/search");
        return;
      }
      setSubmitted(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Não foi possível criar sua conta.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-surface-cream px-6 py-10 text-ink-charcoal">
      <section className="mx-auto max-w-xl rounded-[32px] border border-border-muted bg-white p-8 shadow-panel">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-bordeaux-soft">Nova conta</p>
        <h1 className="mt-3 font-serif text-4xl text-bordeaux">Crie seu acesso</h1>
        <p className="mt-3 text-sm leading-7 text-ink-charcoal/70">
          Sua conta começa sem créditos. Quando receber créditos, cada leitura de laudo descontará o valor definido para aquele documento.
        </p>
        {submitted ? (
          <div className="mt-8 space-y-4 rounded-2xl border border-success-deep/20 bg-success-deep/10 p-5 text-sm leading-7">
            <p className="font-semibold text-success-deep">Conta criada.</p>
            <p>Enviamos um link de confirmação para <strong>{email}</strong>. Confirme o endereço antes de entrar.</p>
            <Link className="inline-flex rounded-full bg-bordeaux px-5 py-3 font-semibold text-white" href="/login">Voltar para o login</Link>
          </div>
        ) : <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
          <label className="block text-sm font-semibold">
            Nome
            <input className="mt-2 w-full rounded-2xl border border-border-muted px-4 py-3 font-normal" minLength={2} onChange={(event) => setName(event.target.value)} required value={name} />
          </label>
          <label className="block text-sm font-semibold">
            Email
            <input className="mt-2 w-full rounded-2xl border border-border-muted px-4 py-3 font-normal" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
          </label>
          <label className="block text-sm font-semibold">
            Senha
            <input className="mt-2 w-full rounded-2xl border border-border-muted px-4 py-3 font-normal" minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
          </label>
          {error ? <p className="rounded-2xl border border-danger-wine/20 bg-danger-wine/10 px-4 py-3 text-sm text-danger-wine">{error}</p> : null}
          <button className="w-full rounded-full bg-bordeaux px-6 py-3 font-semibold text-white disabled:opacity-50" disabled={submitting} type="submit">
            {submitting ? "Criando conta..." : "Criar conta"}
          </button>
        </form>}
        <Link className="mt-5 block text-center text-sm font-semibold text-bordeaux hover:underline" href="/login">
          Já tenho uma conta
        </Link>
      </section>
    </main>
  );
}
