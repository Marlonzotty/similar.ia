"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { verifyEmail } from "../../lib/api-client";
import { AuthFrame, authButton } from "./auth-frame";

export function VerifyEmailScreen() {
  const token = useSearchParams().get("token");
  const validToken = typeof token === "string" && /^[a-f0-9]{64}$/i.test(token);
  const [status, setStatus] = useState<"ready" | "pending" | "success">("ready");
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!validToken || status !== "ready") return;
    setStatus("pending");
    setError(null);
    try {
      await verifyEmail(token);
      setStatus("success");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível confirmar o e-mail.");
      setStatus("ready");
    }
  }

  return (
    <AuthFrame
      title={status === "success" ? "E-mail confirmado" : validToken ? "Confirme seu e-mail" : "Link de confirmação inválido"}
      description={status === "success" ? "Agora você já pode entrar na sua conta." : validToken
        ? "Confirme o endereço de e-mail para liberar o acesso à sua conta."
        : "Abra o link completo que você recebeu no e-mail de cadastro."}
    >
      {error && <p role="alert" className="mb-4 text-sm text-danger-wine">{error}</p>}
      {status !== "success" && validToken ? (
        <button className={authButton} type="button" disabled={status === "pending"} onClick={() => void confirm()}>
          {status === "pending" ? "Confirmando…" : "Confirmar e-mail"}
        </button>
      ) : <Link className={authButton} href="/login">Ir para o login</Link>}
    </AuthFrame>
  );
}
