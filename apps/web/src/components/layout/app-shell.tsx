"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { clearStoredSession, getStoredSessionToken, getStoredSessionUser } from "../../lib/auth";
import { ApiRequestError, getMe, logout } from "../../lib/api-client";

const roleLabels = { admin: "Administração", reviewer: "Revisão", client: "Cliente" };

type AppShellProps = {
  creditsRemaining?: number;
  title: string;
  description: string;
  children: React.ReactNode;
};

export function AppShell({ title, description, creditsRemaining, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [userName, setUserName] = useState("");
  const [userRole, setUserRole] = useState<keyof typeof roleLabels | "guest">("guest");
  const [credits, setCredits] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const token = getStoredSessionToken();
    const storedUser = getStoredSessionUser();

    if (storedUser && token) {
      setUserName(storedUser.name);
      setUserRole(storedUser.role);
      setCredits(storedUser.credits);
    }

    if (!token) {
      return;
    }

    getMe(token)
      .then(({ user }) => {
        if (!active) return;
        setUserName(user.name);
        setUserRole(user.role);
        setCredits(user.credits);
      })
      .catch((error: unknown) => {
        if (!active || !(error instanceof ApiRequestError) || error.status !== 401) return;
        if (getStoredSessionToken()) return;
        setUserName("");
        setUserRole("guest");
        setCredits(null);
      });
    return () => { active = false; };
  }, [pathname]);

  async function handleLogout() {
    try {
      await logout(getStoredSessionToken());
    } catch {
      // Clear the local session even if the network is unavailable.
    }
    clearStoredSession();
    router.push("/login");
  }

  const navItems: { href: Route; label: string }[] = [{ href: "/search", label: "Buscar laudos" }];
  if (userRole !== "guest" && (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_CRM_ENABLED === "true")) {
    navItems.push({ href: "/crm", label: "CRM" });
  }
  if (userRole === "admin" || userRole === "reviewer") {
    navItems.push({ href: "/admin/reports", label: "Fila editorial" }, { href: "/admin/raw-reports", label: "Importados" }, { href: "/admin/reports/new", label: "Novo laudo" });
  }

  if (userRole === "admin") navItems.push({ href: "/admin/credits", label: "Créditos" });

  return (
    <div className="min-h-screen bg-surface-cream text-ink-charcoal">
      <a className="skip-link" href="#conteudo-principal">Ir para o conteúdo principal</a>
      <header className="border-b border-border-muted bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-8">
          <Link href="/" className="font-serif text-xl font-semibold text-bordeaux">SimilarIA</Link>
          <nav aria-label="Navegação principal" className="order-last flex w-full flex-wrap items-center gap-x-1 sm:order-none sm:w-auto">
            {navItems.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}
                className="inline-flex min-h-10 items-center rounded-md px-2.5 text-sm font-medium text-bordeaux hover:bg-surface-cream aria-[current=page]:bg-surface-cream aria-[current=page]:font-semibold">
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-x-3 text-sm">
            {userRole === "guest" ? <Link className="inline-flex min-h-10 items-center font-semibold text-bordeaux underline-offset-4 hover:underline" href="/login">Entrar</Link> : (
              <>
                <span className="max-w-48 truncate" title={userName}>{userName}</span>
                {userRole === "client" ? <span className="whitespace-nowrap font-medium text-bordeaux">{creditsRemaining ?? credits ?? 0} créditos</span>
                  : <span className="hidden text-ink-charcoal/70 lg:inline">{roleLabels[userRole]}</span>}
                <button className="min-h-10 font-semibold text-bordeaux underline-offset-4 hover:underline" onClick={handleLogout} type="button">Sair</button>
              </>
            )}
          </div>
        </div>
      </header>
      <main id="conteudo-principal" className="mx-auto max-w-7xl px-4 pb-10 pt-7 sm:px-8 sm:pt-10">
        <div className="mb-6 border-b border-border-muted pb-5">
          <h1 className="break-words font-serif text-3xl leading-tight text-bordeaux sm:text-4xl">{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-charcoal/80">{description}</p>}
        </div>
        {children}
      </main>
    </div>
  );
}
