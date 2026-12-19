import Link from "next/link";
import type { ReactNode } from "react";

export function AuthFrame({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-surface-cream text-ink-charcoal">
      <header className="border-b border-border-muted/70 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link href="/" className="font-serif text-xl font-semibold text-bordeaux">SimilarIA</Link>
          <Link href="/search" className="text-sm font-semibold text-bordeaux hover:underline">Buscar laudos</Link>
        </div>
      </header>
      <section className="mx-auto max-w-lg px-5 pb-12 pt-8 sm:px-8 sm:pt-16" aria-labelledby="auth-title">
        <div className="rounded-xl border border-border-muted bg-white p-5 sm:p-8">
          <h1 id="auth-title" className="font-serif text-3xl leading-tight text-bordeaux sm:text-4xl">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-ink-charcoal/80">{description}</p>
          <div className="mt-6">{children}</div>
        </div>
      </section>
    </main>
  );
}

export const authInput = "mt-1.5 w-full rounded-md border border-border-muted bg-white px-3 py-2.5 text-base font-normal";
export const authButton = "inline-flex min-h-11 w-full items-center justify-center rounded-md bg-bordeaux px-4 py-2.5 text-sm font-semibold text-white hover:bg-bordeaux-soft disabled:opacity-60";
