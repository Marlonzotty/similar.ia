"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import type { CrmItem } from "../../lib/api-client";
import { getStoredSessionUser } from "../../lib/auth";
import { legalPrompts, matchesPrompt, promptCategories, promptPreview, promptVariables, savedPrompt, type LegalPrompt, type PromptCategory } from "./legal-prompts";

const button = "inline-flex min-h-11 items-center justify-center rounded-md border border-border-muted px-3 py-2 text-sm font-semibold text-bordeaux hover:bg-surface-warm/40 disabled:opacity-50";
const input = "min-w-0 w-full rounded-md border border-border-muted bg-white px-3 py-2 text-base font-normal";
const primary = "min-h-11 rounded-md bg-bordeaux px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
type Props = { items: CrmItem[]; disabled: boolean; onEdit: (item: CrmItem) => void; onDraft: (values: Record<string, string>) => void };

const knownLabels: Record<string, string> = {
  area_e_foro: "Área e foro", relato: "Relato anonimizado", documentos: "Documentos",
  objetivo: "Objetivo", informacoes: "Informações confirmadas", tom_e_canal: "Tom e canal",
  fatos_e_documentos: "Fatos e documentos", questao: "Questão jurídica", recorte: "Área, tribunal e recorte temporal",
  fontes: "Fontes", fatos_e_provas: "Fatos e provas", beneficio: "Benefício pretendido", periodos: "Períodos e fatos",
  posicao_e_fase: "Posição e fase", pedidos: "Pedidos ou defesa", tipo_e_juizo: "Tipo de peça e juízo",
  tese_e_pedidos: "Tese e pedidos", posicao_e_objetivo: "Posição e objetivo", clausulas: "Cláusulas",
  criterios: "Critérios do escritório"
};
function variableLabel(key: string) {
  if (Object.hasOwn(knownLabels, key)) return knownLabels[key];
  const label = key.replace(/_/g, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function PromptLibrary({ items, disabled, onEdit, onDraft }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<PromptCategory | "all">("all");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoriteKey, setFavoriteKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<LegalPrompt | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const previewField = useRef<HTMLTextAreaElement>(null);
  const all = useMemo(() => [...legalPrompts, ...items.map(savedPrompt)], [items]);
  const visible = all.filter((prompt) => (category === "all" || prompt.category === category) && (!onlyFavorites || favorites.includes(prompt.id)) && matchesPrompt(prompt, query));

  useEffect(() => {
    const id = getStoredSessionUser()?.id;
    if (!id) return;
    const key = "similiaria.prompt-favorites:" + id;
    setFavoriteKey(key);
    try {
      const stored: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
      if (Array.isArray(stored)) setFavorites(stored.filter((entry): entry is string => typeof entry === "string").slice(0, 500));
    } catch { /* optional browser storage */ }
  }, []);

  useEffect(() => {
    if (selected) heading.current?.focus();
  }, [selected]);
  useEffect(() => {
    if (disabled) { setSelected(null); setValues({}); setFeedback(""); }
  }, [disabled]);

  function toggleFavorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id];
    setFavorites(next);
    if (favoriteKey) {
      try { window.localStorage.setItem(favoriteKey, JSON.stringify(next)); } catch { /* favorite remains for this visit */ }
    }
  }
  function openPrompt(prompt: LegalPrompt) {
    setValues({}); setFeedback(""); setSelected(prompt);
  }
  function closePrompt() {
    setSelected(null); setValues({}); setFeedback("");
  }
  const preview = selected ? promptPreview(selected.content, values) : null;
  async function copy() {
    if (!preview?.ready || disabled) return;
    try {
      await navigator.clipboard.writeText(preview.text);
      setFeedback("Prompt copiado. Nenhum conteúdo foi enviado à IA.");
    } catch {
      previewField.current?.focus(); previewField.current?.select();
      setFeedback("Não foi possível copiar automaticamente. Copie o texto selecionado.");
    }
  }

  return (
    <div className="min-w-0 p-4 sm:p-5">
      <p className="text-sm text-ink-charcoal/80">Modelos jurídicos editáveis inspirados em <a className="font-semibold text-bordeaux underline underline-offset-2" href="https://github.com/anthropics/claude-for-legal" target="_blank" rel="noreferrer">Claude for Legal</a> e adaptados ao Brasil. Preencha com informações anonimizadas, revise e copie. A biblioteca não executa prompts nem envia dados à IA.</p>
      {selected && preview ? (
        <section className="mt-5 border-t border-border-muted pt-4" aria-label="Preparar prompt">
          <button type="button" className="mb-3 text-sm font-semibold text-bordeaux underline" onClick={closePrompt}>Voltar à biblioteca</button>
          <h3 ref={heading} tabIndex={-1} className="font-serif text-xl text-bordeaux [overflow-wrap:anywhere]">{selected.title}</h3>
          <p className="mt-1 text-sm text-ink-charcoal/75 [overflow-wrap:anywhere]">{selected.purpose}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {promptVariables(selected.content).map((key) => <label key={key} className="grid min-w-0 gap-1 text-sm font-semibold">{variableLabel(key)}
              <textarea className={input} rows={3} maxLength={3000} value={Object.hasOwn(values, key) ? values[key] : ""} disabled={disabled} onChange={(event) => { setValues((current) => ({ ...current, [key]: event.target.value })); setFeedback(""); }} />
            </label>)}
          </div>
          <label className="mt-4 grid min-w-0 gap-1 text-sm font-semibold">Prévia do prompt
            <textarea ref={previewField} readOnly className={input + " resize-y"} rows={10} value={preview.text} />
          </label>
          {preview.missing.length > 0 && <p role="status" className="mt-2 text-sm text-bordeaux">Preencha {preview.missing.length} campo(s) para copiar. Se uma informação não estiver disponível, indique que ela precisa ser confirmada.</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className={primary} disabled={!preview.ready || disabled} onClick={() => void copy()}>Copiar prompt</button>
            {selected.savedItem ? <button type="button" className={button} disabled={disabled} onClick={() => onEdit(selected.savedItem!)}>Editar modelo</button> :
              <button type="button" className={button} disabled={disabled} onClick={() => onDraft({ title: selected.title, purpose: selected.purpose, content: selected.content })}>Salvar como meu modelo</button>}
          </div>
          {!selected.savedItem && <p className="mt-2 text-xs text-ink-charcoal/75">Salvar como modelo guarda somente o texto reutilizável, não os dados preenchidos nesta prévia.</p>}
          {feedback && <p role="status" className="mt-2 text-sm font-semibold text-bordeaux">{feedback}</p>}
          {selected.source && <p className="mt-3 text-xs text-ink-charcoal/75">Referência: <a className="underline" href={selected.source} target="_blank" rel="noreferrer">skill original</a>. Adaptação independente em português para revisão profissional.</p>}
        </section>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1 text-sm font-medium">Buscar modelo
              <input type="search" className={input} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ex.: previdenciário, contrato" />
            </label>
            <label className="grid min-w-0 gap-1 text-sm font-medium">Categoria
              <select className={input} value={category} onChange={(event) => setCategory(event.target.value as PromptCategory | "all")}><option value="all">Todas as categorias</option>{Object.entries(promptCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-border-muted pb-3 text-sm">
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={onlyFavorites} onChange={(event) => setOnlyFavorites(event.target.checked)} /> Somente favoritos</label>
            <p role="status">{visible.length} de {all.length} modelos</p>
          </div>
          {visible.length ? <ul className="divide-y divide-border-muted">
            {visible.map((prompt) => <li key={prompt.id} className="grid min-w-0 gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="text-xs text-ink-charcoal/75">{promptCategories[prompt.category]}</p>
                <h3 className="mt-1 font-semibold text-bordeaux">{prompt.title}</h3>
                <p className="mt-1 text-sm text-ink-charcoal/80">{prompt.purpose || "Modelo personalizado."}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={button} disabled={disabled} onClick={() => openPrompt(prompt)}>Usar modelo</button>
                <button type="button" className={button} aria-label={favorites.includes(prompt.id) ? "Remover dos favoritos: " + prompt.title : "Favoritar: " + prompt.title} aria-pressed={favorites.includes(prompt.id)} disabled={disabled} onClick={() => toggleFavorite(prompt.id)}><StarIcon size={20} weight={favorites.includes(prompt.id) ? "fill" : "regular"} aria-hidden /></button>
                {prompt.savedItem && <button type="button" className={button} disabled={disabled} onClick={() => onEdit(prompt.savedItem!)}>Editar</button>}
              </div>
            </li>)}
          </ul> : <p className="py-5 text-sm text-ink-charcoal/75">Nenhum modelo corresponde aos filtros.</p>}
          <p className="mt-3 text-xs text-ink-charcoal/75">Favoritos ficam neste navegador. Os modelos que você salva ficam na sua conta no CRM.</p>
        </>
      )}
    </div>
  );
}
