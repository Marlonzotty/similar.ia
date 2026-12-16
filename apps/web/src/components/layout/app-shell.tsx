"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { clearStoredSession, getStoredSessionToken, getStoredSessionUser } from "../../lib/auth";
import { getMe, logout } from "../../lib/api-client";

const roleLabels = { admin: "Administração", reviewer: "Revisão", client: "Cliente" };

type AppShellProps = {
  creditsRemaining?: number;
  title: string;
  eyebrow: string;
  description: string;
  children: React.ReactNode;
};

export function AppShell({ title, eyebrow, description, creditsRemaining, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [userName, setUserName] = useState("Sessão não iniciada");
  const [userRole, setUserRole] = useState<keyof typeof roleLabels | "guest">("guest");
  const [credits, setCredits] = useState<number | null>(null);

  useEffect(() => {
    const token = getStoredSessionToken();
    const storedUser = getStoredSessionUser();

    if (storedUser) {
      setUserName(storedUser.name);
      setUserRole(storedUser.role);
      setCredits(storedUser.credits);
    }

    if (!token) {
      return;
    }

    getMe(token)
      .then(({ user }) => {
        setUserName(user.name);
        setUserRole(user.role);
        setCredits(user.credits);
      })
      .catch(() => {
        clearStoredSession();
        setUserName("Sessão não iniciada");
        setUserRole("guest");
        setCredits(null);
      });
  }, [pathname]);

  async function handleLogout() {
    const token = getStoredSessionToken();

    try {
      await logout(token);
    } catch {
      // noop
    }

    clearStoredSession();
    router.push("/login");
  }

  return (
    <main className="min-h-screen bg-surface-cream text-ink-charcoal">
      <a className="skip-link" href="#conteudo-principal">
        Ir para o conteúdo principal
      </a>
      <header className="bg-bordeaux text-surface-cream">
        <div className="mx-auto max-w-4xl px-6 pb-10 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link href="/" className="font-serif text-xl font-semibold uppercase tracking-tight">
              SimilarIA
            </Link>
            <nav aria-label="Navegação principal" className="flex flex-wrap items-center gap-2 text-sm">
              <Link className="rounded-full border border-surface-cream px-4 py-1.5 font-semibold text-surface-cream hover:border-surface-warm hover:text-white" href="/search">
                Busca
              </Link>
              {(userRole === "admin" || userRole === "reviewer") ? (
                <>
                  <Link className="rounded-full border border-surface-cream px-4 py-1.5 font-semibold text-surface-cream hover:border-surface-warm hover:text-white" href="/admin/reports">
                    Fila
                  </Link>
                  <Link className="rounded-full border border-surface-cream px-4 py-1.5 font-semibold text-surface-cream hover:border-surface-warm hover:text-white" href={"/admin/raw-reports" as Route}>
                      Laudos importados
                  </Link>
                  <Link className="rounded-full border border-surface-cream px-4 py-1.5 font-semibold text-surface-cream hover:border-surface-warm hover:text-white" href="/admin/reports/new">
                    Novo laudo
                  </Link>
                </>
              ) : null}
              {userRole !== "guest" && (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_CRM_ENABLED === "true") ? (
                <Link className="rounded-full border border-surface-cream px-4 py-1.5 font-semibold text-surface-cream hover:border-surface-warm hover:text-white" href={"/crm" as Route}>
                  CRM
                </Link>
              ) : null}
              {userRole === "guest" ? <Link className="font-semibold underline underline-offset-4" href="/login">Entrar</Link> : <button
                className="rounded-full bg-surface-warm px-4 py-1.5 font-bold text-bordeaux hover:bg-white"
                onClick={handleLogout}
                type="button"
              >
                Sair
              </button>}
            </nav>
          </div>
          <p className="mt-8 text-xs font-semibold uppercase tracking-[0.24em] text-surface-warm">{eyebrow}</p>
          <h1 className="mt-3 font-serif text-3xl uppercase break-words leading-[1.05] tracking-tight">{title}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-surface-cream">{description}</p>
          <div className="mt-5 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-surface-cream">{userName}</span>
            {userRole !== "guest" ? <span className="uppercase tracking-[0.16em] text-surface-warm">{roleLabels[userRole]}</span> : null}
            {userRole === "client" ? (
              <span className="rounded-full bg-surface-warm px-2.5 py-0.5 font-bold text-bordeaux">
                {creditsRemaining ?? credits ?? 0} créditos
              </span>
            ) : null}
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-4xl px-6 py-8">
        <div id="conteudo-principal">{children}</div>
      </div>
    </main>
  );
}
