"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "../../components/layout/app-shell";
import { getStoredSessionToken } from "../../lib/auth";
import { ApiRequestError, getMe, lookupAdminCreditAccount, grantAdminCredits, type AdminCreditGrant, type CreditAccount, type CreditTransaction } from "../../lib/api-client";

const inputClass = "mt-1 block min-h-11 w-full min-w-0 rounded-md border border-border-muted bg-white px-3 py-2 text-sm";
const primaryClass = "inline-flex min-h-11 items-center justify-center rounded-md bg-bordeaux px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50";
const outlineClass = "inline-flex min-h-11 items-center justify-center rounded-md border border-border-muted px-4 py-2 text-sm font-semibold text-bordeaux disabled:opacity-50";
const transactionKinds: Record<string, string> = { grant: "Concessão", consumption: "Leitura de laudo", signup: "Cadastro", purchase: "Compra", refund: "Estorno", adjustment: "Ajuste" };
const dateFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export function AdminCreditsScreen() {
  const [access, setAccess] = useState<"loading" | "admin" | "denied" | "unavailable">("loading");
  const [email, setEmail] = useState("");
  const [account, setAccount] = useState<CreditAccount | null>(null);
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [amount, setAmount] = useState("100");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<AdminCreditGrant | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<CreditTransaction | null>(null);

  useEffect(() => {
    let active = true;
    const token = getStoredSessionToken();
    if (!token) { setAccess("denied"); return; }
    getMe(token).then(({ user }) => { if (active) setAccess(user.role === "admin" ? "admin" : "denied"); })
      .catch((err: unknown) => { if (active) setAccess(err instanceof ApiRequestError && (err.status === 401 || err.status === 403) ? "denied" : "unavailable"); });
    return () => { active = false; };
  }, []);

  async function search(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = getStoredSessionToken();
    if (!token || busy || pending) return;
    setBusy(true); setError(""); setAccount(null); setReceipt(null);
    try {
      const result = await lookupAdminCreditAccount(token, email.trim());
      setAccount(result.account); setVerificationRequired(result.verificationRequired);
      setEmail(result.account.email); setAmount("100"); setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível localizar a conta.");
    } finally { setBusy(false); }
  }

  const validAmount = /^\d+$/.test(amount) && Number(amount) >= 1 && Number(amount) <= 100000;
  const canGrant = account?.status === "active" && (!verificationRequired || account.emailVerified);
  function review(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!account || !canGrant || !validAmount || reason.trim().length < 3 || busy || pending) return;
    setError(""); setReceipt(null); setUncertain(false);
    setPending({
      accountId: account.id, email: account.email, amount: Number(amount), expectedBalance: account.balance,
      reason: reason.trim(), operationId: crypto.randomUUID()
    });
  }

  async function confirm() {
    if (!pending || !account || busy) return;
    const token = getStoredSessionToken();
    if (!token) { setError("Inicie uma sessão de administrador novamente."); return; }
    setBusy(true); setError("");
    try {
      const result = await grantAdminCredits(token, pending);
      const transaction = result.transaction;
      setReceipt(transaction);
      setAccount((previous) => previous && {
        ...previous, balance: result.balance,
        history: [transaction, ...previous.history.filter((entry) => entry.id !== transaction.id)].slice(0, 30)
      });
      setPending(null); setUncertain(false); setReason("");
      // The grant already succeeded; failure refreshing the history is not a reason to repeat it.
      try {
        const fresh = await lookupAdminCreditAccount(token, pending.email);
        setAccount(fresh.account); setVerificationRequired(fresh.verificationRequired);
      } catch { /* Keep the confirmed receipt and balance. */ }
    } catch (err) {
      if (err instanceof ApiRequestError && err.status >= 400 && err.status < 500) {
        setPending(null); setUncertain(false);
        setError(err.message);
        if (err.status === 409 || err.status === 404) {
          setAccount(null);
          try {
            const fresh = await lookupAdminCreditAccount(token, pending.email);
            setAccount(fresh.account); setVerificationRequired(fresh.verificationRequired);
          } catch { /* A fresh search is required. */ }
        }
      } else {
        setUncertain(true);
        setError("Não foi possível confirmar o resultado. Repita a mesma operação abaixo; ela é protegida contra duplicidade.");
      }
    } finally { setBusy(false); }
  }

  return <AppShell title="Créditos de clientes" description="Localize uma conta pelo e-mail exato, confira o saldo e registre concessões de créditos.">
    {access === "loading" ? <p role="status">Verificando acesso…</p> : access !== "admin" ?
      <div className="space-y-3"><p role="alert">{access === "unavailable" ? "Não foi possível verificar o acesso. Recarregue a página." : "Esta área é exclusiva de administradores."}</p><Link href="/login" className={outlineClass}>Entrar</Link></div> :
      <div className="max-w-4xl space-y-6">
        <form onSubmit={search} className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 basis-64 text-sm font-semibold">E-mail da conta
            <input className={inputClass} type="email" name="email" maxLength={190} required value={email} onChange={e => { setEmail(e.target.value); setAccount(null); setReceipt(null); setError(""); }} disabled={busy || Boolean(pending)} placeholder="cliente@exemplo.com" />
          </label>
          <button type="submit" className={primaryClass} disabled={busy || Boolean(pending)}>Localizar conta</button>
        </form>
        {error && <p role="alert" className="rounded-md border border-border-muted p-3 text-sm text-danger-wine">{error}</p>}
        {account && <>
          <section className="space-y-4 rounded-md border border-border-muted bg-white p-4 sm:p-6" aria-labelledby="account-heading">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><h2 id="account-heading" className="break-words text-xl font-bold text-bordeaux">{account.name}</h2><p className="break-all text-sm">{account.email}</p></div>
              <div><span className="block text-sm text-ink-charcoal/75">Saldo atual</span><span className="text-2xl font-semibold tabular-nums text-bordeaux">{account.balance.toLocaleString("pt-BR")} créditos</span></div>
            </div>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div><dt className="font-semibold">Status da conta</dt><dd>{account.status === "active" ? "Ativa" : "Suspensa"}</dd></div>
              <div><dt className="font-semibold">Verificação de e-mail</dt><dd>{account.emailVerified ? "Verificado" : "Pendente"}{account.emailVerifiedAt ? ` em ${dateFormat.format(new Date(account.emailVerifiedAt))}` : ""}</dd></div>
            </dl>
            {!canGrant && <p className="border-t border-border-muted pt-3 text-sm">{account.status !== "active" ? "Contas suspensas não podem receber créditos." : "A confirmação do e-mail é necessária para conceder créditos."}</p>}
            {canGrant && !pending && <form onSubmit={review} className="space-y-3 border-t border-border-muted pt-4">
              <h3 className="font-semibold">Adicionar créditos</h3>
              {!account.emailVerified && <p className="text-sm text-ink-charcoal/75">E-mail ainda não verificado. A confirmação obrigatória está desativada neste ambiente; confira o endereço antes de prosseguir.</p>}
              <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
                <label className="text-sm font-semibold">Quantidade<input className={inputClass} type="number" min={1} max={100000} step={1} required value={amount} onChange={e => setAmount(e.target.value)} /></label>
                <label className="text-sm font-semibold">Motivo<input className={inputClass} required minLength={3} maxLength={200} value={reason} placeholder="Ex.: crédito de teste" onChange={e => setReason(e.target.value)} /></label>
              </div>
              <button type="submit" className={primaryClass} disabled={busy || !validAmount || reason.trim().length < 3}>Revisar concessão</button>
            </form>}
            {pending && <div className="space-y-3 border-t border-border-muted pt-4" aria-label="Confirmação da concessão">
              <h3 className="font-semibold text-bordeaux">Confirmar concessão</h3>
              <p className="text-sm break-words">Adicionar <strong>{pending.amount.toLocaleString("pt-BR")} créditos</strong> a <strong className="break-all">{pending.email}</strong>. Saldo anterior: {pending.expectedBalance.toLocaleString("pt-BR")}; saldo previsto: {(pending.expectedBalance + pending.amount).toLocaleString("pt-BR")}.</p>
              <p className="break-words text-sm">Motivo: {pending.reason}</p>
              <div className="flex flex-wrap gap-2"><button type="button" className={primaryClass} disabled={busy} onClick={confirm}>{busy ? "Registrando…" : uncertain ? "Verificar/repetir operação" : "Confirmar créditos"}</button><button type="button" className={outlineClass} disabled={busy || uncertain} onClick={() => { setPending(null); setError(""); }}>Voltar</button></div>
            </div>}
            {receipt && <p role="status" className="border-t border-border-muted pt-3 text-sm font-semibold text-bordeaux">Concessão registrada: +{receipt.amount.toLocaleString("pt-BR")} créditos. Saldo atual: {account.balance.toLocaleString("pt-BR")}.</p>}
          </section>
          <section aria-labelledby="history-heading">
            <h2 id="history-heading" className="border-b border-border-muted pb-3 text-lg font-semibold text-bordeaux">Últimas 30 movimentações</h2>
            {!account.history.length ? <p className="py-4 text-sm">Nenhuma movimentação registrada.</p> : <ul className="divide-y divide-border-muted">
              {account.history.map(entry => <li key={entry.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 py-3 text-sm">
                <div className="min-w-0"><p className="font-semibold">{transactionKinds[entry.kind] ?? entry.kind}</p><p className="break-words text-ink-charcoal/75">{entry.description || "Sem observação"}</p></div>
                <p className="text-right font-semibold tabular-nums">{entry.amount > 0 ? "+" : ""}{entry.amount.toLocaleString("pt-BR")}</p>
                <p className="text-xs text-ink-charcoal/75">{dateFormat.format(new Date(entry.createdAt))}</p><p className="text-right text-xs">Saldo {entry.balanceAfter.toLocaleString("pt-BR")}</p>
              </li>)}
            </ul>}
          </section>
        </>}
      </div>}
  </AppShell>;
}
