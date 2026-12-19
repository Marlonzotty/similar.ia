"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signup } from "../../lib/api-client";
import { storeSession } from "../../lib/auth";
import { AuthFrame, authButton, authInput } from "./auth-frame";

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
    <AuthFrame title={submitted ? "Confirme seu e-mail" : "Criar conta"} description={submitted
      ? `Enviamos um link para ${email}. Confirme o endereço antes de entrar.`
      : "A conta começa sem créditos. O custo em créditos aparece na busca, antes de abrir o laudo."}>
      {submitted ? (
        <Link className={authButton} href="/login">Ir para o login</Link>
      ) : (
        <>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <label className="block text-sm font-semibold">
              Nome
              <input className={authInput} autoComplete="name" name="name" minLength={2} maxLength={160} onChange={(event) => setName(event.target.value)} required value={name} />
            </label>
            <label className="block text-sm font-semibold">
              E-mail
              <input className={authInput} autoComplete="email" name="email" maxLength={190} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
            </label>
            <label className="block text-sm font-semibold">
              Senha
              <input aria-describedby="password-hint" className={authInput} autoComplete="new-password" name="password" minLength={8} maxLength={200} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
            </label>
            <p id="password-hint" className="text-sm text-ink-charcoal/75">Use pelo menos 8 caracteres.</p>
            {error && <p role="alert" className="text-sm leading-6 text-danger-wine">{error}</p>}
            <button className={authButton} disabled={submitting} type="submit">
              {submitting ? "Criando conta…" : "Criar conta"}
            </button>
          </form>
          <Link className="mt-6 block text-sm font-semibold text-bordeaux underline underline-offset-2" href="/login">Já tenho conta</Link>
        </>
      )}
    </AuthFrame>
  );
}
