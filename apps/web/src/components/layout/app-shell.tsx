"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { clearStoredSession, getStoredSessionToken, getStoredSessionUser } from "../../lib/auth";
import { getMe, logout } from "../../lib/api-client";

type AppShellProps = {
  title: string;
  eyebrow: string;
  description: string;
  children: React.ReactNode;
};

export function AppShell({ title, eyebrow, description, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [userName, setUserName] = useState("Sessao offline");
  const [userRole, setUserRole] = useState<string>("guest");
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
        setUserName("Sessao offline");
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
    <main className="min-h-screen bg-surface-cream px-4 py-6 text-ink-charcoal sm:px-6 lg:px-8">
      <a className="skip-link" href="#conteudo-principal">
        Ir para o conteudo principal
      </a>
      <div className="relative mx-auto max-w-7xl">
        <div className="overflow-hidden rounded-[32px] border border-border-muted bg-white/85 shadow-panel backdrop-blur">
          <header className="border-b border-border-muted/80 bg-white/70 px-6 py-5">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-bordeaux-soft">{eyebrow}</p>
                <div className="space-y-2">
                  <h1 className="font-serif text-4xl leading-tight text-bordeaux">{title}</h1>
                  <p className="max-w-3xl text-sm leading-7 text-ink-charcoal/75">{description}</p>
                </div>
              </div>
              <div className="flex flex-col gap-3 rounded-[24px] border border-border-muted bg-surface-warm/65 px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold text-ink-charcoal">{userName}</p>
                  <p className="uppercase tracking-[0.16em] text-bordeaux-soft">{userRole}</p>
                  {userRole === "client" ? <p className="mt-1 text-xs font-semibold text-bordeaux">{credits ?? 0} créditos</p> : null}
                </div>
                <nav aria-label="Navegacao principal" className="flex flex-wrap gap-2">
                  <Link className="rounded-full border border-bordeaux px-4 py-2 font-semibold text-bordeaux hover:bg-bordeaux/5" href="/search">
                    Busca
                  </Link>
                  <Link className="rounded-full border border-bordeaux px-4 py-2 font-semibold text-bordeaux hover:bg-bordeaux/5" href="/admin/reports">
                    Fila
                  </Link>
                  {userRole !== "guest" ? (
                    <Link className="rounded-full border border-bordeaux px-4 py-2 font-semibold text-bordeaux hover:bg-bordeaux/5" href={"/admin/raw-reports" as Route}>
                      Laudos importados
                    </Link>
                  ) : null}
                  <Link className="rounded-full border border-bordeaux px-4 py-2 font-semibold text-bordeaux hover:bg-bordeaux/5" href="/admin/reports/new">
                    Novo laudo
                  </Link>
                  <button
                    className="rounded-full bg-bordeaux px-4 py-2 font-semibold text-white hover:bg-bordeaux-soft"
                    onClick={handleLogout}
                    type="button"
                  >
                    Encerrar sessao
                  </button>
                </nav>
              </div>
            </div>
          </header>
          <div className="px-4 py-5 sm:px-6">
            <div aria-hidden="true" className="mb-5 h-px bg-gradient-to-r from-transparent via-border-muted to-transparent" />
            <div id="conteudo-principal">{children}</div>
          </div>
        </div>
      </div>
    </main>
  );
}
