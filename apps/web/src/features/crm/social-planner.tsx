"use client";

import { useEffect, useMemo, useState } from "react";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import type { CrmItem } from "../../lib/api-client";
import { brasiliaDay, displayCrmDate, hasDraftPlaceholders } from "./workflows";
import { shiftSocialMonth, socialAgenda, socialCalendarDays, socialDate, socialDayCounts, socialDraftTemplates, socialFormatLabels, socialIsOverdue, socialMatches, socialMonth, socialMonthLabel, socialNetworkLabels, socialStatusLabels } from "./social-workflows";

const buttonClass = "inline-flex min-h-10 items-center justify-center rounded-md border border-border-muted px-3 py-2 text-sm font-medium text-bordeaux hover:bg-surface-warm/40 disabled:opacity-50";
const inputClass = "min-h-11 min-w-0 w-full rounded-md border border-border-muted bg-white px-3 text-sm";
const labelFor = (labels: Record<string, string>, value: unknown) => labels[String(value)] ?? String(value ?? "—");

type Props = {
  items: CrmItem[];
  disabled: boolean;
  onEdit: (item: CrmItem) => void;
  onDraft: (values: Record<string, string>) => void;
};

export function SocialPlanner({ items, disabled, onEdit, onDraft }: Props) {
  const [today, setToday] = useState("");
  const [month, setMonth] = useState("");
  const [range, setRange] = useState("month");
  const [network, setNetwork] = useState("all");
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const [copyFeedback, setCopyFeedback] = useState("");
  useEffect(() => {
    const update = () => setToday(brasiliaDay());
    update(); setMonth(socialMonth());
    const timer = window.setInterval(update, 60000);
    window.addEventListener("focus", update);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", update); };
  }, []);
  const filtered = useMemo(() => items.filter((item) => (network === "all" || item.network === network) && (status === "all" || item.status === status) && socialMatches(item, query)), [items, network, status, query]);
  const visible = useMemo(() => socialAgenda(filtered.filter((item) => {
    const day = socialDate(item.scheduledFor);
    return range === "all" || (range === "month" ? day?.startsWith(month) : range === "unscheduled" ? day === null : range === "overdue" ? socialIsOverdue(item, today) : day === range);
  }), today), [filtered, month, range, today]);
  const counts = useMemo(() => socialDayCounts(filtered), [filtered]);
  const selectedDay = socialDate(range);

  function moveMonth(delta: number) {
    setMonth((value) => shiftSocialMonth(value, delta)); setRange("month");
  }
  function newDraft(template?: typeof socialDraftTemplates[number]) {
    const values: Record<string, string> = { status: "nao_iniciada", ...(selectedDay ? { scheduledFor: selectedDay } : {}) };
    if (template) {
      const { label: _label, ...fields } = template;
      Object.assign(values, fields);
      if (network !== "all") values.network = network;
    } else if (network !== "all") values.network = network;
    onDraft(values);
  }
  async function copy(text: string) {
    if (!text.trim() || hasDraftPlaceholders(text)) return;
    try { await navigator.clipboard.writeText(text); setCopyFeedback("Texto copiado. Nenhuma publicação foi enviada."); }
    catch { setCopyFeedback("Não foi possível copiar. Selecione e copie o texto manualmente."); }
  }

  if (!month || !today) return <p className="p-5 text-sm">Carregando calendário…</p>;
  return (
    <div className="min-w-0 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="font-serif text-xl text-bordeaux">Calendário editorial</h3><p className="mt-1 text-sm text-ink-charcoal/75">Planejamento por data, canal e formato. A publicação é manual.</p></div>
        <button type="button" className="min-h-11 rounded-md bg-bordeaux px-3 text-sm font-semibold text-white disabled:opacity-50" disabled={disabled} onClick={() => newDraft()}>{selectedDay ? "Criar pauta neste dia" : "Nova pauta"}</button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="grid min-w-0 gap-1 text-sm font-medium">Buscar pauta<input type="search" className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Título, tema ou legenda" /></label>
        <label className="grid min-w-0 gap-1 text-sm font-medium">Rede<select className={inputClass} value={network} onChange={(e) => setNetwork(e.target.value)}><option value="all">Todas as redes</option>{Object.entries(socialNetworkLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="grid min-w-0 gap-1 text-sm font-medium">Status<select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">Todos os status</option>{Object.entries(socialStatusLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-y-2">
        <h4 className="text-base font-semibold capitalize text-bordeaux">{socialMonthLabel(month)}</h4>
        <div className="flex gap-1">
          <button type="button" className={buttonClass} aria-label="Mês anterior" onClick={() => moveMonth(-1)}><CaretLeftIcon size={18} /></button>
          <button type="button" className={buttonClass} onClick={() => { setMonth(socialMonth()); setRange("month"); }}>Hoje</button>
          <button type="button" className={buttonClass} aria-label="Próximo mês" onClick={() => moveMonth(1)}><CaretRightIcon size={18} /></button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-px overflow-hidden rounded-md border border-border-muted bg-border-muted" aria-label="Dias do mês">
        {["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"].map((label) => <span className="bg-surface-warm/40 py-2 text-center text-xs font-semibold" key={label}>{label}</span>)}
        {socialCalendarDays(month).map((day,index) => day ? <button key={day} type="button" aria-pressed={range === day} aria-current={day === today ? "date" : undefined} aria-label={`${displayCrmDate(day)}, ${counts[day] ?? 0} pauta(s)`}
          className="flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 bg-white text-sm hover:bg-surface-warm/50 aria-pressed:bg-bordeaux aria-pressed:text-white aria-[current=date]:font-bold sm:min-h-16"
          onClick={() => setRange(range === day ? "month" : day)}>
          <span>{Number(day.slice(-2))}</span>{Boolean(counts[day]) && <span className="text-xs font-semibold">{counts[day]}<span className="hidden sm:inline"> pauta{counts[day] === 1 ? "" : "s"}</span></span>}
        </button> : <span key={`blank-${index}`} className="min-h-12 bg-surface-warm/30" />)}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {[
          ["month","Mês selecionado"],
          ["all","Todas"],
          ["unscheduled",`Sem data (${filtered.filter((item) => !socialDate(item.scheduledFor)).length})`],
          ["overdue",`Atrasadas (${filtered.filter((item) => socialIsOverdue(item,today)).length})`]
        ].map(([key,label]) => <button type="button" key={key} className={`${buttonClass} aria-pressed:border-bordeaux aria-pressed:bg-bordeaux aria-pressed:text-white`} aria-pressed={range===key} onClick={() => setRange(key)}>{label}</button>)}
      </div>
      <div className="mt-5 border-y border-border-muted py-3">
        <h4 className="text-sm font-semibold text-bordeaux">Começar com um modelo editável</h4>
        <div className="mt-2 flex flex-wrap gap-2">{socialDraftTemplates.map((template) => <button key={template.label} type="button" disabled={disabled} className={buttonClass} onClick={() => newDraft(template)}>{template.label}</button>)}</div>
        <p className="mt-2 text-xs text-ink-charcoal/75">Revise fatos, fontes e conteúdo antes de copiar. Não há publicação automática nem geração de alegações.</p>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold text-bordeaux">{selectedDay ? `Pautas de ${displayCrmDate(selectedDay)}` : range === "month" ? "Pautas do mês" : range === "unscheduled" ? "Pautas sem data" : range === "overdue" ? "Pautas atrasadas" : "Todas as pautas"}</h4>
        <p role="status" className="text-sm text-ink-charcoal/75">{visible.length} de {items.length} pautas</p>
      </div>
      {copyFeedback && <p role="status" className="mt-2 text-sm font-medium text-bordeaux">{copyFeedback}</p>}
      {visible.length === 0 ? <p className="py-5 text-sm text-ink-charcoal/75">Nenhuma pauta neste filtro. Crie uma pauta ou altere o filtro.</p> : (
        <ul className="mt-2 divide-y divide-border-muted">
          {visible.map((item) => <li className="py-4 text-sm [overflow-wrap:anywhere]" key={item.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><h5 className="font-semibold">{String(item.title ?? "Sem título")}</h5>
                {Boolean(item.centralTheme) && <p className="mt-1 text-ink-charcoal/75">{String(item.centralTheme)}</p>}
                <p className="mt-1 text-xs">{labelFor(socialNetworkLabels,item.network)} / {labelFor(socialFormatLabels,item.format)} / {labelFor(socialStatusLabels,item.status)}</p>
                <p className="mt-1 text-xs font-medium">{socialDate(item.scheduledFor) ? displayCrmDate(item.scheduledFor) : "Sem data"}{socialIsOverdue(item,today) && <strong className="ml-2 text-bordeaux">Atrasada</strong>}</p>
              </div>
              <button type="button" disabled={disabled} onClick={() => onEdit(item)} className={buttonClass}><PencilSimpleIcon size={16} className="mr-1" />Editar pauta</button>
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-sm font-medium text-bordeaux">Ver legenda e roteiro</summary>
              {(["caption", "notes"] as const).map((field) => {
                const text = String(item[field] ?? "");
                return <div className="mt-3" key={field}>
                  <h6 className="font-semibold">{field === "caption" ? "Legenda" : "Roteiro e observações"}</h6>
                  <p className="mt-1 whitespace-pre-wrap">{text || "Não preenchido."}</p>
                  {text && <button type="button" className={`${buttonClass} mt-2`} disabled={disabled || hasDraftPlaceholders(text)} onClick={() => void copy(text)}>{field === "caption" ? "Copiar legenda" : "Copiar roteiro e observações"}</button>}
                  {hasDraftPlaceholders(text) && <p className="mt-1 text-xs text-ink-charcoal/75">Edite os campos entre colchetes antes de copiar.</p>}
                </div>;
              })}
            </details>
          </li>)}
        </ul>
      )}
    </div>
  );
}
