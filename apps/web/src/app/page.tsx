const highlights = [
  "Base curada com revisao humana obrigatoria",
  "Busca por texto livre, CBO, CNAE, estado, ano e tese",
  "Topicos juridicos assistivos ancorados no laudo selecionado"
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-surface-cream text-ink-charcoal">
      <section className="mx-auto flex max-w-6xl flex-col gap-12 px-6 py-16 lg:flex-row lg:items-center">
        <div className="max-w-2xl space-y-6">
          <span className="inline-flex rounded-full border border-border-muted bg-white/70 px-4 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-bordeaux-soft">
            Curadoria documental juridica
          </span>
          <div className="space-y-4">
            <h1 className="font-serif text-5xl leading-tight text-bordeaux">
              Pesquisa tecnicamente comparavel para litigio trabalhista.
            </h1>
            <p className="max-w-xl text-lg leading-8 text-ink-charcoal/80">
              SimilarIA organiza laudos tecnicos com fluxo editorial, busca explicada e acesso controlado a documentos publicados.
            </p>
          </div>
          <div className="flex flex-wrap gap-4">
            <a
              className="rounded-full border border-border-muted bg-white px-6 py-3 text-sm font-semibold text-ink-charcoal transition hover:bg-surface-warm"
              href="/login"
            >
              Login seed
            </a>
            <a
              className="rounded-full bg-bordeaux px-6 py-3 text-sm font-semibold text-white transition hover:bg-bordeaux-soft"
              href="/search"
            >
              Entrar na pesquisa
            </a>
            <a
              className="rounded-full border border-bordeaux px-6 py-3 text-sm font-semibold text-bordeaux transition hover:bg-bordeaux/5"
              href="/admin/reports"
            >
              Abrir area editorial
            </a>
          </div>
        </div>
        <div className="w-full max-w-xl rounded-[32px] border border-border-muted bg-white p-8 shadow-panel">
          <div className="space-y-5">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.22em] text-bordeaux-soft">
                Base institucional
              </p>
              <h2 className="mt-2 font-serif text-3xl text-ink-charcoal">
                Fluxo editorial antes da busca.
              </h2>
            </div>
            <ul className="space-y-3 text-sm leading-7 text-ink-charcoal/80">
              {highlights.map((item) => (
                <li key={item} className="rounded-2xl border border-border-muted bg-surface-warm px-4 py-3">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </main>
  );
}
