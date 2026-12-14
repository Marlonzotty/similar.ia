import Link from "next/link";

const exampleSearches = [
  "ruído em metalúrgica",
  "calor em cozinha industrial",
  "esforço repetitivo em supermercado",
  "fumos de soldagem"
];

const steps = [
  {
    number: "1",
    title: "Descreva o caso",
    text: "Escreva em linguagem natural o que o trabalhador fazia ou escolha os filtros de CBO, CNAE, estado, ano e tese."
  },
  {
    number: "2",
    title: "Compare os laudos",
    text: "Os resultados chegam ranqueados, com os dados essenciais de cada documento e uma explicação da ordem dos resultados."
  },
  {
    number: "3",
    title: "Entenda o porquê",
    text: "Cada resultado explica, em texto simples, os pontos que influenciaram a posição do laudo na busca."
  }
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-surface-cream text-ink-charcoal">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-5">
        <span className="font-serif text-xl font-semibold uppercase tracking-tight text-bordeaux">
          SimilarIA
        </span>
        <Link
          className="text-sm font-semibold uppercase tracking-[0.14em] text-bordeaux underline-offset-4 hover:underline"
          href="/login"
        >
          Entrar
        </Link>
      </header>

      <section className="bg-bordeaux text-surface-cream">
        <div className="mx-auto max-w-6xl px-6 pb-14 pt-12 sm:pb-20 sm:pt-20">
          <span className="text-xs font-semibold uppercase tracking-[0.28em] text-surface-warm">
            Pesquisa de laudos técnicos
          </span>
          <h1 className="mt-6 max-w-4xl font-serif font-bold text-[clamp(2.15rem,9vw,5.25rem)] uppercase leading-[1.02] tracking-tight">
            Encontre o <span className="text-surface-warm">laudo comparável</span> ao seu caso.
          </h1>
          <p className="mt-5 max-w-md text-base leading-7 text-surface-cream">
            Descreva seu caso e veja por que cada documento aparece na busca.
          </p>

          <form action="/search" method="get" className="mt-8 max-w-2xl">
            <label
              className="text-xs font-semibold uppercase tracking-[0.2em] text-surface-warm"
              htmlFor="q"
            >
              O que você está procurando?
            </label>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row">
              <input
                id="q"
                name="q"
                maxLength={1000}
                className="min-w-0 flex-1 rounded-2xl bg-surface-cream px-5 py-4 text-base text-ink-charcoal placeholder:text-[#685961]"
                placeholder="Ex.: ruído em metalúrgica"
                type="search"
              />
              <button
                className="shrink-0 rounded-2xl bg-surface-warm px-6 py-4 text-sm font-bold uppercase tracking-[0.14em] text-bordeaux transition hover:bg-white"
                type="submit"
              >
                Buscar laudos
              </button>
            </div>
          </form>

          <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2">
            <span className="w-full text-xs font-semibold uppercase tracking-[0.2em] text-surface-warm">
              Experimente
            </span>
            {exampleSearches.map((example) => (
              <Link
                key={example}
                href={`/search?q=${encodeURIComponent(example)}`}
                className="border-b border-surface-warm pb-0.5 text-sm font-medium text-surface-cream transition hover:border-surface-warm hover:text-white"
              >
                {example}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-14">
        <h2 className="font-serif text-2xl uppercase tracking-tight text-bordeaux">
          Como funciona
        </h2>
        <div className="mt-8 grid gap-8 md:grid-cols-3">
          {steps.map((step) => (
            <div key={step.number} className="flex gap-5">
              <span className="font-serif text-4xl leading-none text-bordeaux">{step.number}</span>
              <div>
                <h3 className="text-base font-bold uppercase tracking-[0.08em] text-ink-charcoal">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-ink-charcoal/75">{step.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-border-muted">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <h2 className="font-serif text-2xl uppercase tracking-tight text-bordeaux">Depoimentos</h2>
          <p className="mt-3 max-w-md text-sm leading-7">Em breve.</p>
        </div>
      </section>

      <section className="bg-surface-warm text-bordeaux">
        <div className="mx-auto max-w-6xl px-6 py-14">
          <h2 className="font-serif text-2xl uppercase leading-tight tracking-tight">
            Confira a fonte original.
          </h2>
          <p className="mt-4 max-w-md text-sm leading-7 text-bordeaux/85">
            Confira os dados do laudo e a fonte indicada antes de citar o documento. Uma referência externa aponta para a fonte original e não é um PDF hospedado pela SimilarIA.
          </p>
          <Link
            href="/search"
            className="mt-7 inline-flex rounded-2xl bg-bordeaux px-7 py-4 text-sm font-bold uppercase tracking-[0.14em] text-surface-cream transition hover:bg-bordeaux-soft"
          >
            Abrir a busca
          </Link>
        </div>
      </section>

      <footer className="bg-bordeaux text-surface-cream">
        <p className="mx-auto max-w-6xl px-6 py-8 text-sm leading-6">
          SimilarIA. Use a fonte original para conferir os dados antes de citar um laudo.
        </p>
      </footer>
    </main>
  );
}
