import Link from "next/link";

const exampleSearches = ["ruído em metalúrgica", "calor em cozinha industrial", "fumos de soldagem"];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-surface-cream text-ink-charcoal">
      <header className="border-b border-border-muted bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <span className="font-serif text-xl font-semibold text-bordeaux">SimilarIA</span>
          <nav aria-label="Navegação principal" className="flex items-center gap-4 text-sm sm:gap-6">
            <a className="inline-flex min-h-11 items-center text-bordeaux underline-offset-4 hover:underline" href="#escritorio">Escritório virtual</a>
            <Link className="inline-flex min-h-11 items-center font-semibold text-bordeaux underline-offset-4 hover:underline" href="/login">Entrar</Link>
          </nav>
        </div>
      </header>
      <section className="border-b border-border-muted" aria-labelledby="home-title">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-16">
          <h1 id="home-title" className="max-w-3xl font-serif text-4xl leading-tight text-bordeaux sm:text-6xl">
            Pesquisa de laudos e escritório virtual para advocacia
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-ink-charcoal/85">
            Encontre laudos técnicos comparáveis ao seu caso e organize clientes, processos, prazos e documentos no mesmo lugar.
          </p>
          <form action="/search" method="get" className="mt-7 max-w-2xl">
            <label className="text-sm font-semibold" htmlFor="q">Descreva a atividade ou a exposição do trabalhador</label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input id="q" name="q" maxLength={1000}
                className="min-h-12 min-w-0 flex-1 rounded-md border border-border-muted bg-white px-4 text-base placeholder:text-ink-charcoal/60"
                placeholder="Ex.: exposição a ruído em metalúrgica" type="search" />
              <button className="min-h-12 rounded-md bg-bordeaux px-5 py-3 text-sm font-semibold text-white hover:bg-bordeaux-soft" type="submit">Buscar laudos</button>
            </div>
          </form>
          <ul aria-label="Exemplos de busca" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {exampleSearches.map((example) => <li key={example}>
              <Link href={`/search?q=${encodeURIComponent(example)}`} className="text-bordeaux underline underline-offset-4">{example}</Link>
            </li>)}
          </ul>
        </div>
      </section>
      <section id="escritorio" className="scroll-mt-6 border-b border-border-muted bg-white" aria-labelledby="escritorio-titulo">
        <div className="mx-auto grid max-w-7xl gap-6 px-5 py-9 sm:px-8 md:grid-cols-[0.9fr_1.1fr] md:gap-12 md:py-12">
          <div>
            <h2 id="escritorio-titulo" className="font-serif text-3xl leading-tight text-bordeaux">Seu escritório virtual</h2>
            <p className="mt-3 max-w-md text-sm leading-6">Acompanhe o trabalho desde o primeiro contato até o andamento do processo, sem espalhar informações em planilhas e conversas.</p>
          </div>
          <dl className="divide-y divide-border-muted border-y border-border-muted text-sm leading-6">
            <div className="py-3 sm:grid sm:grid-cols-[11rem_1fr] sm:gap-3">
              <dt className="font-semibold text-bordeaux">Contatos e clientes</dt>
              <dd>Registre novos contatos, acompanhe retornos e organize os atendimentos.</dd>
            </div>
            <div className="py-3 sm:grid sm:grid-cols-[11rem_1fr] sm:gap-3">
              <dt className="font-semibold text-bordeaux">Processos e prazos</dt>
              <dd>Consulte a fase, o tribunal e os prazos de cada processo.</dd>
            </div>
            <div className="py-3 sm:grid sm:grid-cols-[11rem_1fr] sm:gap-3">
              <dt className="font-semibold text-bordeaux">Documentos e rotina</dt>
              <dd>Organize documentos dos clientes e reúna modelos de mensagens e orientações de trabalho.</dd>
            </div>
          </dl>
        </div>
      </section>
      <section className="mx-auto grid max-w-7xl gap-8 px-5 py-10 sm:px-8 md:grid-cols-2 md:py-12" aria-label="Sobre a pesquisa">
        <div>
          <h2 className="font-serif text-2xl text-bordeaux">Refine a pesquisa</h2>
          <p className="mt-2 max-w-lg text-sm leading-6">Use os filtros da busca para comparar laudos por ocupação, atividade econômica, estado, ano ou tese.</p>
        </div>
        <div>
          <h2 className="font-serif text-2xl text-bordeaux">Confira a fonte antes de citar</h2>
          <p className="mt-2 max-w-lg text-sm leading-6">Uma referência externa leva à fonte original. Ela não é um PDF hospedado pela SimilarIA.</p>
        </div>
      </section>
      <footer className="border-t border-border-muted bg-white">
        <p className="mx-auto max-w-7xl px-5 py-5 text-sm text-ink-charcoal/75 sm:px-8">SimilarIA</p>
      </footer>
    </main>
  );
}
