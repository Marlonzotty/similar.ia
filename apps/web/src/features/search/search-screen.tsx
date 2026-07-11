"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "../../components/layout/app-shell";
import { MetricCard, StatePanel } from "../../components/ui/states";
import { getStoredSessionToken, getStoredSessionUser } from "../../lib/auth";
import {
  getSearchFilters,
  searchReports,
  type SearchFiltersResponse,
  type SearchResponse
} from "../../lib/api-client";
import type { SearchFilters } from "@similiaria/domain";

const emptyFilters: SearchFilters = {
  cnaeCodes: [],
  cboCodes: [],
  stateCodes: [],
  years: [],
  harmfulAgentIds: [],
  documentTypes: [],
  thesisTypes: []
};

function formatField(field: string) {
  if (field === "technicalSummary") {
    return "resumo tecnico";
  }

  if (field === "harmfulAgents") {
    return "agentes nocivos";
  }

  if (field === "conclusionText") {
    return "conclusao tecnica";
  }

  if (field === "workActivity") {
    return "atividade";
  }

  return field;
}

function MultiSelect({
  label,
  options,
  values,
  onToggle
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  values: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-bordeaux-soft">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.length ? (
          options.map((option) => {
            const active = values.includes(option.value);

            return (
              <button
                key={option.value}
                className={`rounded-full border px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] transition ${
                  active
                    ? "border-bordeaux bg-bordeaux text-white"
                    : "border-border-muted bg-white text-ink-charcoal hover:bg-bordeaux/5"
                }`}
                onClick={() => onToggle(option.value)}
                type="button"
              >
                {option.label}
              </button>
            );
          })
        ) : (
          <p className="text-sm text-ink-charcoal/55">Sem opcoes disponiveis.</p>
        )}
      </div>
    </div>
  );
}

function toggleStringFilter(
  filters: SearchFilters,
  key: keyof Omit<SearchFilters, "years">,
  value: string
): SearchFilters {
  const currentValues = filters[key] as string[];
  const nextValues = currentValues.includes(value)
    ? currentValues.filter((item) => item !== value)
    : [...currentValues, value];

  return {
    ...filters,
    [key]: nextValues
  };
}

function toggleYearFilter(filters: SearchFilters, year: number): SearchFilters {
  const nextYears = filters.years.includes(year)
    ? filters.years.filter((item) => item !== year)
    : [...filters.years, year];

  return {
    ...filters,
    years: nextYears
  };
}

function countActiveFilters(filters: SearchFilters) {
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

export function SearchScreen() {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<SearchFilters>(emptyFilters);
  const [availableFilters, setAvailableFilters] = useState<SearchFiltersResponse | null>(null);
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storedUser = getStoredSessionUser();

  useEffect(() => {
    const token = getStoredSessionToken();

    if (!token) {
      setError("Sessao obrigatoria. Entre com um usuario seed para usar a busca.");
      setLoading(false);
      return;
    }

    async function load() {
      try {
        const [filtersResponse, searchResponse] = await Promise.all([
          getSearchFilters(token),
          searchReports(token, {
            query: "",
            filters: emptyFilters,
            page: 1,
            pageSize: 10
          })
        ]);

        setAvailableFilters(filtersResponse);
        setResults(searchResponse);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Falha ao carregar a busca.");
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, []);

  async function executeSearch(nextQuery = query, nextFilters = filters) {
    const token = getStoredSessionToken();

    if (!token) {
      setError("Sessao expirada. Entre novamente.");
      return;
    }

    setSearching(true);
    setError(null);

    try {
      const response = await searchReports(token, {
        query: nextQuery,
        filters: nextFilters,
        page: 1,
        pageSize: 10
      });

      setResults(response);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "Falha ao executar a busca.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <AppShell
      description="Busca textual combinada com filtros estruturados, explicacao resumida por resultado e visibilidade limitada aos laudos permitidos para cada perfil."
      eyebrow="Pesquisa de laudos"
      title="Busca do cliente"
    >
      <section className="grid gap-4 md:grid-cols-3">
        <MetricCard
          hint={
            storedUser?.role === "client"
              ? "Somente documentos publicados entram na busca."
              : "Perfis internos visualizam toda a base seed."
          }
          label="Perfil"
          value={storedUser?.role ?? "guest"}
        />
        <MetricCard label="Resultados" value={loading ? "..." : results?.pagination.total ?? 0} />
        <MetricCard
          hint="CNAE, CBO, ano, tese e agentes nocivos podem ser combinados."
          label="Filtros ativos"
          value={countActiveFilters(filters)}
        />
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="space-y-5 rounded-[28px] border border-border-muted bg-surface-warm/70 p-5 lg:sticky lg:top-6 lg:self-start">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-bordeaux-soft">Sessao</p>
            <p className="font-semibold text-ink-charcoal">{storedUser?.email ?? "Nao autenticado"}</p>
            <p className="text-sm text-ink-charcoal/70">
              {storedUser?.role === "client"
                ? "Resultados restritos a laudos publicados."
                : "Perfil interno pode consultar toda a base seed."}
            </p>
          </div>

          <MultiSelect
            label="CNAE"
            onToggle={(value) => setFilters((current) => toggleStringFilter(current, "cnaeCodes", value))}
            options={(availableFilters?.cnaeCodes ?? []).map((value) => ({ value, label: value }))}
            values={filters.cnaeCodes}
          />
          <MultiSelect
            label="CBO"
            onToggle={(value) => setFilters((current) => toggleStringFilter(current, "cboCodes", value))}
            options={(availableFilters?.cboCodes ?? []).map((value) => ({ value, label: value }))}
            values={filters.cboCodes}
          />
          <MultiSelect
            label="Estado"
            onToggle={(value) => setFilters((current) => toggleStringFilter(current, "stateCodes", value))}
            options={(availableFilters?.stateCodes ?? []).map((value) => ({ value, label: value }))}
            values={filters.stateCodes}
          />
          <MultiSelect
            label="Ano"
            onToggle={(value) => setFilters((current) => toggleYearFilter(current, Number(value)))}
            options={(availableFilters?.years ?? []).map((value) => ({ value: String(value), label: String(value) }))}
            values={filters.years.map(String)}
          />
          <MultiSelect
            label="Tipo"
            onToggle={(value) => setFilters((current) => toggleStringFilter(current, "documentTypes", value))}
            options={(availableFilters?.documentTypes ?? []).map((value) => ({ value, label: value }))}
            values={filters.documentTypes}
          />
          <MultiSelect
            label="Tese"
            onToggle={(value) => setFilters((current) => toggleStringFilter(current, "thesisTypes", value))}
            options={(availableFilters?.thesisTypes ?? []).map((value) => ({ value, label: value }))}
            values={filters.thesisTypes}
          />
          <MultiSelect
            label="Agente nocivo"
            onToggle={(value) => setFilters((current) => toggleStringFilter(current, "harmfulAgentIds", value))}
            options={(availableFilters?.harmfulAgents ?? []).map((agent) => ({ value: agent.id, label: agent.label }))}
            values={filters.harmfulAgentIds}
          />

          <button
            className="w-full rounded-2xl border border-border-muted bg-white px-4 py-3 text-sm font-semibold text-bordeaux hover:bg-bordeaux/5"
            onClick={() => {
              setFilters(emptyFilters);
              setQuery("");
              void executeSearch("", emptyFilters);
            }}
            type="button"
          >
            Limpar filtros
          </button>
        </aside>

        <section className="space-y-5">
          <div className="rounded-[28px] border border-border-muted bg-white p-6 shadow-panel">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-bordeaux-soft">Busca principal</p>
            <h2 className="mt-3 max-w-3xl font-serif text-3xl leading-tight text-ink-charcoal">
              Encontre laudos similares em minutos
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-ink-charcoal/70">
              Descreva o caso, aplique filtros e revise sinais tecnicos antes de abrir o documento completo.
            </p>
            <div className="mt-4 flex flex-col gap-4 md:flex-row">
              <input
                aria-label="Pesquisar laudos por linguagem natural"
                className="min-h-14 flex-1 rounded-2xl border border-border-muted bg-surface-cream px-4 text-sm outline-none transition focus:border-accent-gold"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Descreva o caso do seu cliente"
                value={query}
              />
              <button
                className="rounded-2xl bg-bordeaux px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-bordeaux/60"
                disabled={searching || loading}
                onClick={() => void executeSearch()}
                type="button"
              >
                {searching ? "Pesquisando..." : "Pesquisar"}
              </button>
            </div>
          </div>

          <div aria-live="polite" className="rounded-[28px] border border-border-muted bg-surface-warm/60 p-4 text-sm text-ink-charcoal/75">
            {loading
              ? "Carregando filtros e laudos disponiveis..."
              : `${results?.pagination.total ?? 0} resultado(s) encontrados.`}
          </div>

          {error ? (
            <StatePanel
              action={
                <button
                  className="rounded-full border border-danger-wine px-4 py-2 text-sm font-semibold text-danger-wine"
                  onClick={() => void executeSearch()}
                  type="button"
                >
                  Tentar novamente
                </button>
              }
              description={error}
              title="Nao foi possivel executar a busca"
              tone="danger"
            />
          ) : null}

          {!loading && !error && !results?.items.length ? (
            <StatePanel
              action={
                <button
                  className="rounded-full border border-bordeaux px-4 py-2 text-sm font-semibold text-bordeaux"
                  onClick={() => {
                    setFilters(emptyFilters);
                    setQuery("");
                    void executeSearch("", emptyFilters);
                  }}
                  type="button"
                >
                  Limpar filtros
                </button>
              }
              description="Ajuste o termo livre ou remova combinacoes de filtros muito restritivas."
              title="Nenhum laudo encontrado"
            />
          ) : null}

          <div className="space-y-4">
            {results?.items.map((item) => (
              <article key={item.reportId} className="rounded-[28px] border border-border-muted bg-white p-6 shadow-panel">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-bordeaux-soft">
                        {item.metadata.stateCode} • {item.metadata.documentYear} • {item.metadata.documentType}
                      </p>
                      <h2 className="mt-2 font-serif text-2xl text-ink-charcoal">{item.title}</h2>
                    </div>
                    <p className="text-sm leading-7 text-ink-charcoal/80">{item.explanation.summary}</p>
                    <div className="flex flex-wrap gap-2">
                      {item.explanation.matchedFields.map((field) => (
                        <span
                          key={field}
                          className="rounded-full border border-border-muted bg-surface-cream px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-bordeaux"
                        >
                          {formatField(field)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-[24px] border border-border-muted bg-surface-warm px-4 py-3 text-right">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-bordeaux-soft">Similaridade</p>
                    <p className="mt-2 font-serif text-3xl text-bordeaux">{Math.round(item.score * 100)}%</p>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-ink-charcoal/70">
                  <span className="rounded-full bg-surface-cream px-3 py-2">Tese: {item.metadata.thesisType}</span>
                  <span className="rounded-full bg-surface-cream px-3 py-2">CBO: {item.metadata.cboCode}</span>
                  <span className="rounded-full bg-surface-cream px-3 py-2">CNAE: {item.metadata.cnaeCode}</span>
                  <span className="rounded-full bg-accent-gold/20 px-3 py-2 text-bordeaux">Leitura: {item.creditCost ?? 1} crédito(s)</span>
                  {item.metadata.harmfulAgentIds.map((agentId) => {
                    const label =
                      availableFilters?.harmfulAgents.find((agent) => agent.id === agentId)?.label ?? agentId;

                    return (
                      <span key={agentId} className="rounded-full bg-bordeaux/10 px-3 py-2 text-bordeaux">
                        {label}
                      </span>
                    );
                  })}
                </div>
                <div className="mt-5">
                  <Link
                    className="inline-flex rounded-full border border-bordeaux px-4 py-2 text-sm font-semibold text-bordeaux transition hover:bg-bordeaux/5"
                    href={`/reports/${item.reportId}`}
                  >
                    Abrir laudo
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      </section>
    </AppShell>
  );
}
