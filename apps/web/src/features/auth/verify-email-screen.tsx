"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { verifyEmail } from "../../lib/api-client";

export function VerifyEmailScreen() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [message, setMessage] = useState("Confirmando seu email...");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("Link de confirmação incompleto.");
      return;
    }

    verifyEmail(token)
      .then((result) => setMessage(result.message))
      .catch((verificationError) => {
        setError(verificationError instanceof Error ? verificationError.message : "Não foi possível confirmar o email.");
      });
  }, [token]);

  return (
    <main className="min-h-screen bg-surface-cream px-6 py-10 text-ink-charcoal">
      <section className="mx-auto max-w-xl rounded-[32px] border border-border-muted bg-white p-8 text-center shadow-panel">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-bordeaux-soft">Confirmação de conta</p>
        <h1 className="mt-3 font-serif text-4xl text-bordeaux">{error ? "Link inválido" : "Email confirmado"}</h1>
        <p className={`mt-5 text-sm leading-7 ${error ? "text-danger-wine" : "text-ink-charcoal/75"}`}>{error ?? message}</p>
        <Link className="mt-7 inline-flex rounded-full bg-bordeaux px-6 py-3 text-sm font-semibold text-white" href="/login">Ir para o login</Link>
      </section>
    </main>
  );
}
