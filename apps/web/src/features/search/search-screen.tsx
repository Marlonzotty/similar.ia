"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getStoredSessionToken, getStoredSessionUser, type SessionUser } from "../../lib/auth";
import {
  getSearchFilters,
  searchReports,
  type SearchFiltersResponse,
  type SearchResponse
} from "../../lib/api-client";
import type { SearchFilters, SearchResultItem } from "@similiaria/domain";

const emptyFilters: SearchFilters = {
  cnaeCodes: [],
  cboCodes: [],
  stateCodes: [],
  years: [],
  harmfulAgentIds: [],
  documentTypes: [],
  thesisTypes: []
};

const thesisLabels: Record<string, string> = {
  referencia_externa: "Referência externa",
  adicional_insalubridade: "Adicional de insalubridade",
  aposentadoria_especial: "Aposentadoria especial",
  nr17_ergonomia: "Ergonomia / NR-17",
  equiparacao_salarial: "Equiparação salarial",
  dano_moral: "Dano moral"
};

const documentTypeLabels: Record<string, string> = {
  laudo_pericial: "Laudo pericial",
  ppp: "PPP",
  ltcat: "LTCAT"
};

const harmfulAgentLabels: Record<string, string> = {
  noise: "Ruído",
  heat: "Calor",
  fumes: "Fumos metálicos"
};

const fieldLabels: Record<string, string> = {
  title: "título",
  technicalSummary: "resumo técnico",
  conclusionText: "conclusão",
  workActivity: "atividade",
  thesisType: "tese",
  harmfulAgents: "agentes nocivos",
  cboCode: "CBO", cnaeCode: "CNAE", catalogThemes: "temas do laudo", metadata: "filtros aplicados"
};

function labelFor(map: Record<string, string>, key: string) {
  return map[key] ?? key;
}

function toggleValue(values: string[], value: string) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function toggleNumberValue(values: number[], value: number) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function FilterGroup({
  label,
  children
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-sm font-semibold text-surface-warm">{label}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function FilterChip({
  active,
  label,
  onToggle
}: {
  active: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
        active
          ? "border-surface-warm bg-surface-warm text-bordeaux"
          : "border-surface-cream/40 text-surface-cream/90 hover:border-surface-warm hover:text-white"
      }`}
      aria-pressed={active}
      onClick={onToggle}
      type="button"
    >
      {label}
    </button>
  );
}

function activeFilterCount(filters: SearchFilters) {
  return (
    filters.cnaeCodes.length +
    filters.cboCodes.length +
    filters.stateCodes.length +
    filters.years.length +
    filters.harmfulAgentIds.length +
    filters.documentTypes.length +
    filters.thesisTypes.length
  );
}

function ResultCard({ item, showCreditCost }: { item: SearchResultItem; showCreditCost: boolean }) {
  const external = item.metadata.thesisType === "referencia_externa";
  const creditCost = item.creditCost ?? (external ? null : 1);
  const locationDate = [item.metadata.stateCode, item.metadata.documentYear > 0 ? item.metadata.documentYear : null].filter(Boolean).join(", ");
  const details = [
    item.metadata.cboCode && `CBO ${item.metadata.preview && item.metadata.cboCode === "Não informado" ? "não localizado com segurança" : item.metadata.cboCode}`,
    item.metadata.cnaeCode && `CNAE ${item.metadata.preview && item.metadata.cnaeCode === "Não informado" ? "não localizado com segurança" : item.metadata.cnaeCode}`,
    ...item.metadata.harmfulAgentIds.map((id) => labelFor(harmfulAgentLabels, id))
  ].filter(Boolean).join(", ");
  return (
    <article className="border-b border-border-muted bg-white px-4 py-5 sm:px-6 last:border-b-0">
      <div className="flex flex-wrap gap-2">
        <span className="rounded-md border border-border-muted px-2 py-1 text-xs font-semibold text-bordeaux">
          {labelFor(documentTypeLabels, item.metadata.documentType)}
        </span>
        {locationDate ? <span className="self-center text-xs text-ink-charcoal/80">{locationDate}</span> : null}
        <span className="rounded-md bg-surface-warm px-2 py-1 text-xs font-medium text-bordeaux">
          {labelFor(thesisLabels, item.metadata.thesisType)}
        </span>
      </div>

      <h3 className="mt-3 text-lg font-bold leading-snug text-ink-charcoal">{item.title}</h3>

      {item.metadata.preview ? (
        <div className="mt-3 space-y-1 text-sm leading-6 text-ink-charcoal">
          <p className="font-semibold text-bordeaux">Prévia do texto do laudo</p>
          {item.metadata.preview.jobTitle !== "Não informado" && <p>Função: {item.metadata.preview.jobTitle}</p>}
          {item.metadata.preview.themes.length > 0 ? (
            <p>Temas mencionados: {item.metadata.preview.themes.map((theme) => theme.label).join(", ")}.</p>
          ) : <p>Nenhum tema ocupacional identificado no texto extraído.</p>}
          <p className="text-xs text-ink-charcoal/75">
            {item.metadata.preview.aiReviewed ? "OCR com auxílio de IA. " : "Extração de texto/OCR. "}
            {item.metadata.preview.conflicts.length ? "Há informações conflitantes; revise o documento. " : ""}
            As menções não comprovam exposição ou conclusão pericial.
          </p>
          {(["cboCode", "cnaeCode"] as const).map((field) => {
            const page = item.metadata.preview?.evidence[field];
            return page ? <p className="text-xs text-ink-charcoal/75" key={field}>{field === "cboCode" ? "CBO" : "CNAE"} localizado na página {page}.</p> : null;
          })}
        </div>
      ) : null}

      <div className="mt-4 border-t border-border-muted pt-3">
        <p className="text-sm font-semibold text-bordeaux">
          {external ? "Por que esta referência apareceu" : "Por que este laudo apareceu"}
        </p>
        <p className="mt-1.5 text-sm leading-6 text-ink-charcoal/85">{item.explanation.summary}</p>
        {item.explanation.matchedFields.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {item.explanation.matchedFields.map((field) => (
              <span
                key={field}
                className="rounded-md border border-border-muted px-2 py-0.5 text-xs text-ink-charcoal"
              >
                {labelFor(fieldLabels, field)}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-5 text-ink-charcoal">
          {details}
          {showCreditCost && creditCost !== null && creditCost > 0 ? <span className="block font-semibold">{creditCost} {creditCost === 1 ? "crédito" : "créditos"} no primeiro acesso</span> : null}
        </p>
        <Link
          className="inline-flex min-h-11 shrink-0 items-center rounded-md bg-bordeaux px-4 py-2.5 text-sm font-semibold text-surface-cream transition hover:bg-bordeaux-soft"
          href={`/reports/${item.reportId}`}
          prefetch={false}
        >
          {external ? "Ver referência" : "Abrir laudo"}
        </Link>
      </div>
    </article>
  );
}

export function SearchScreen() {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<SearchFilters>(emptyFilters);
  const [availableFilters, setAvailableFilters] = useState<SearchFiltersResponse | null>(null);
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [storedUser, setStoredUser] = useState<SessionUser | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [submitted, setSubmitted] = useState({ query: "", filters: emptyFilters });
  const pageSize = 10;

  useEffect(() => {
    const initialQuery = (new URLSearchParams(window.location.search).get("q") ?? "").slice(0, 1000);
    setQuery(initialQuery);
    setStoredUser(getStoredSessionUser());
    const token = getStoredSessionToken();
    if (!token) {
      setNeedsLogin(true);
      setLoading(false);
      return;
    }

    let active = true;
    Promise.all([
      getSearchFilters(token),
      searchReports(token, { query: initialQuery, filters: emptyFilters, page: 1, pageSize })
    ]).then(([options, response]) => {
      if (!active) return;
      setAvailableFilters(options);
      setSubmitted({ query: initialQuery, filters: emptyFilters });
      setResults(response);
    }).catch(() => {
      if (!active) return;
      if (!getStoredSessionToken()) setNeedsLogin(true);
      else setError("Não foi possível carregar a busca. Tente recarregar a página.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function handleSearch(nextQuery = query, nextFilters = filters, page = 1) {
    const token = getStoredSessionToken();
    if (!token) {
      setNeedsLogin(true);
      setResults(null);
      return;
    }
    setSearching(true);
    setError(null);
    try {
      const response = await searchReports(token, { query: nextQuery, filters: nextFilters, page, pageSize });
      setSubmitted({ query: nextQuery, filters: nextFilters });
      setResults(response);
    } catch {
      if (!getStoredSessionToken()) {
        setNeedsLogin(true);
        setResults(null);
      } else {
        setError(results ? "Não foi possível atualizar a busca. Os resultados anteriores continuam abaixo." : "Não foi possível executar a busca. Tente novamente.");
      }
    } finally {
      setSearching(false);
    }
  }

  const filterCount = activeFilterCount(filters);
  const page = results?.pagination.page ?? 1;
  const total = results?.pagination.total ?? 0;
  const pageCount = Math.ceil(total / pageSize);
  const signInHref = `/login?q=${encodeURIComponent(query)}` as const;

  return (
    <main className="min-h-screen bg-surface-cream text-ink-charcoal">
      <div className="bg-bordeaux text-surface-cream">
        <header className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link href="/" className="font-serif text-xl font-semibold">
            SimilarIA
          </Link>
          {storedUser && !needsLogin ? (
            <nav aria-label="Conta" className="flex flex-wrap items-center justify-end gap-3 text-sm">
              {(process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_CRM_ENABLED === "true") && (
                <Link href="/crm" className="font-semibold underline underline-offset-4">CRM</Link>
              )}
              {storedUser.role === "client" ? <span className="rounded-full bg-surface-warm px-3 py-1 text-xs font-bold text-bordeaux">{storedUser.credits} créditos</span> : <Link href="/admin/reports" className="underline underline-offset-4">Área editorial</Link>}
              <Link href="/login" className="underline underline-offset-4">Trocar conta</Link>
            </nav>
          ) : <Link href={signInHref} className="text-sm font-semibold underline underline-offset-4">Entrar</Link>}
        </header>

        <section className="mx-auto max-w-6xl px-6 pb-10 pt-8">
          <h1 className="mb-4 font-serif text-3xl leading-tight sm:text-4xl">Pesquisa de laudos</h1>
          <form onSubmit={(event) => {
            event.preventDefault();
            if (!loading && !searching && !needsLogin) void handleSearch();
          }}>
            <label
              className="text-sm font-semibold text-surface-warm"
              htmlFor="busca"
            >
              O que você está procurando?
            </label>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row">
              <input
                id="busca"
                className="w-full min-w-0 rounded-md bg-surface-cream px-4 py-3 text-base text-ink-charcoal placeholder:text-[#685961]"
                onChange={(event) => setQuery(event.target.value)}
                maxLength={1000}
                type="search"
                placeholder="Ex.: ruído em metalúrgica"
                value={query}
              />
              {needsLogin ? <Link className="rounded-md bg-surface-warm px-5 py-3 text-center text-sm font-bold text-bordeaux" href={signInHref}>Entrar para buscar</Link> : <button
                className="shrink-0 rounded-md bg-surface-warm px-5 py-3 text-sm font-semibold text-bordeaux transition hover:bg-white disabled:opacity-60"
                disabled={loading || searching}
                type="submit"
              >
                {searching ? "Buscando…" : "Buscar"}
              </button>}
            </div>
          </form>

          {availableFilters && !needsLogin ? <div className="mt-5 flex items-center justify-between">
            <button
              className="flex items-center gap-2 text-sm font-semibold text-surface-warm"
              aria-expanded={filtersOpen}
              aria-controls="filtros"
              onClick={() => setFiltersOpen((open) => !open)}
              type="button"
            >
              Filtros
              {filterCount > 0 ? (
                <span className="rounded-full bg-surface-warm px-2 py-0.5 text-xs text-bordeaux">
                  {filterCount}
                </span>
              ) : null}
              <span aria-hidden="true" className={`transition ${filtersOpen ? "rotate-45" : ""}`}>+</span>
            </button>
            {filterCount > 0 ? (
              <button
                className="text-xs font-semibold text-surface-cream/80 underline underline-offset-4"
                disabled={searching}
                onClick={() => {
                  setFilters(emptyFilters);
                  void handleSearch(query, emptyFilters);
                }}
                type="button"
              >
                Limpar filtros
              </button>
            ) : null}
          </div> : null}

          {availableFilters && !needsLogin ? (
            <div id="filtros" hidden={!filtersOpen} className="mt-5 space-y-5 border-t border-surface-cream pt-5">
              <p className="text-sm">Selecione os filtros e clique em Buscar para aplicá-los.</p>
              <FilterGroup label="Tese">
                {availableFilters.thesisTypes.map((value) => (
                  <FilterChip
                    key={value}
                    active={filters.thesisTypes.includes(value)}
                    label={labelFor(thesisLabels, value)}
                    onToggle={() => setFilters((f) => ({ ...f, thesisTypes: toggleValue(f.thesisTypes, value) }))}
                  />
                ))}
              </FilterGroup>
              <FilterGroup label="Agente nocivo">
                {availableFilters.harmfulAgents.map((agent) => (
                  <FilterChip
                    key={agent.id}
                    active={filters.harmfulAgentIds.includes(agent.id)}
                    label={agent.label}
                    onToggle={() => setFilters((f) => ({ ...f, harmfulAgentIds: toggleValue(f.harmfulAgentIds, agent.id) }))}
                  />
                ))}
              </FilterGroup>
              <FilterGroup label="Estado">
                {availableFilters.stateCodes.map((value) => (
                  <FilterChip
                    key={value}
                    active={filters.stateCodes.includes(value)}
                    label={value}
                    onToggle={() => setFilters((f) => ({ ...f, stateCodes: toggleValue(f.stateCodes, value) }))}
                  />
                ))}
              </FilterGroup>
              <FilterGroup label="Ano do documento">
                {availableFilters.years.map((value) => (
                  <FilterChip
                    key={value}
                    active={filters.years.includes(value)}
                    label={String(value)}
                    onToggle={() => setFilters((f) => ({ ...f, years: toggleNumberValue(f.years, value) }))}
                  />
                ))}
              </FilterGroup>
              <FilterGroup label="Tipo de documento">
                {availableFilters.documentTypes.map((value) => (
                  <FilterChip
                    key={value}
                    active={filters.documentTypes.includes(value)}
                    label={labelFor(documentTypeLabels, value)}
                    onToggle={() => setFilters((f) => ({ ...f, documentTypes: toggleValue(f.documentTypes, value) }))}
                  />
                ))}
              </FilterGroup>
              <FilterGroup label="CBO">
                {availableFilters.cboCodes.map((value) => (
                  <FilterChip key={value} active={filters.cboCodes.includes(value)} label={value}
                    onToggle={() => setFilters((f) => ({ ...f, cboCodes: toggleValue(f.cboCodes, value) }))} />
                ))}
              </FilterGroup>
              <FilterGroup label="CNAE">
                {availableFilters.cnaeCodes.map((value) => (
                  <FilterChip
                    key={value}
                    active={filters.cnaeCodes.includes(value)}
                    label={value}
                    onToggle={() => setFilters((f) => ({ ...f, cnaeCodes: toggleValue(f.cnaeCodes, value) }))}
                  />
                ))}
              </FilterGroup>
            </div>
          ) : null}
        </section>
      </div>

      <section className="mx-auto max-w-6xl px-6 py-8">
        <div className="flex items-baseline justify-between">
          <h2 className="font-serif text-2xl text-bordeaux">Resultados</h2>
          <p role="status" className="text-sm text-ink-charcoal">
            {loading || searching ? "Carregando…" : results ? `${total} ${total === 1 ? "resultado" : "resultados"}` : ""}
          </p>
        </div>

        {error ? (
          <div role="alert" className="mt-4 rounded-xl border border-danger-wine/40 bg-danger-wine/10 px-5 py-4 text-sm text-danger-wine">
            {error}
          </div>
        ) : null}

        {needsLogin ? <div className="mt-4 rounded-xl bg-white px-5 py-5 text-sm">Entre na sua conta para pesquisar. O termo que você digitou será mantido.</div> : null}

        {!loading && results && results.items.length === 0 ? (
          <div className="mt-4 rounded-2xl bg-white px-6 py-10 text-center">
            <p className="font-serif text-xl text-bordeaux">
              Nenhum laudo encontrado
            </p>
            <p className="mt-2 text-sm text-ink-charcoal/70">
              Tente termos mais amplos ou remova alguns filtros.
            </p>
          </div>
        ) : null}

        <div className="mt-4 overflow-hidden rounded-lg">
          {results?.items.map((item) => <ResultCard key={item.reportId} item={item} showCreditCost={storedUser?.role === "client"} />)}
        </div>
        {pageCount > 1 ? <nav className="mt-5 flex flex-wrap items-center justify-between gap-3" aria-label="Páginas dos resultados">
          <button type="button" className="p-2 font-semibold text-bordeaux underline disabled:opacity-50" disabled={searching || page <= 1} onClick={() => void handleSearch(submitted.query, submitted.filters, page - 1)}>Anterior</button>
          <span className="text-sm">Página {page} de {pageCount}</span>
          <button type="button" className="p-2 font-semibold text-bordeaux underline disabled:opacity-50" disabled={searching || page >= pageCount} onClick={() => void handleSearch(submitted.query, submitted.filters, page + 1)}>Próxima</button>
        </nav> : null}
      </section>
    </main>
  );
}
