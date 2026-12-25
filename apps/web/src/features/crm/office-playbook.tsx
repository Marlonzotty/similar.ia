"use client";

import { useState } from "react";
import type { CrmItem, CrmSection } from "../../lib/api-client";
import { officeRoutines, routineGuidance, routineSource } from "./playbook-routines";
import type { CrmPlaybookStage } from "@similiaria/domain";

const button = "inline-flex min-h-11 items-center justify-center rounded-md border border-border-muted px-3 text-sm font-semibold text-bordeaux disabled:opacity-50";
const primary = "inline-flex min-h-11 items-center justify-center rounded-md bg-bordeaux px-3 text-sm font-semibold text-white disabled:opacity-50";
const moduleLabel = { leads: "Leads", clients: "Clientes", processes: "Processos", documents: "Documentos", "message-templates": "Mensagens", "social-posts": "Redes sociais" };

export function OfficePlaybook({ items, disabled, initialStage, onStageChange, onEdit, onDraft, onNavigate }: {
  items: CrmItem[]; disabled: boolean; initialStage: CrmPlaybookStage | null;
  onStageChange: (stage: CrmPlaybookStage) => void;
  onEdit: (item: CrmItem) => void; onDraft: (values: Record<string, string>) => void; onNavigate: (section: CrmSection) => void;
}) {
  const [stage, setStage] = useState<CrmPlaybookStage>(initialStage ?? "primeiro_contato");
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [status, setStatus] = useState("");
  const routine = officeRoutines.find(row => row.stage === stage) ?? officeRoutines[0]!;
  const saved = items.filter(item => item.stage === stage);
  function changeStage(next: CrmPlaybookStage) {
    setStage(next); setChecked(new Set()); setStatus(""); onStageChange(next);
  }
  function toggle(index: number) {
    setChecked(previous => { const next = new Set(previous); if (next.has(index)) next.delete(index); else next.add(index); return next; });
    setStatus("");
  }
  async function copy() {
    try { await navigator.clipboard.writeText(routine.title + "\n\n" + routineGuidance(routine, checked)); setStatus("Checklist copiado. Nenhum registro foi alterado."); }
    catch { setStatus("Não foi possível copiar. Use Personalizar modelo para consultar e copiar o texto."); }
  }
  return <div className="p-4 sm:p-5">
    <label className="block text-sm font-semibold">Etapa do escritório
      <select disabled={disabled} className="mt-1 block min-h-11 w-full max-w-lg min-w-0 rounded-md border border-border-muted bg-white px-3 text-sm" value={stage} onChange={e => changeStage(e.target.value as CrmPlaybookStage)}>
        {officeRoutines.map(row => <option key={row.stage} value={row.stage}>{row.title}</option>)}
      </select>
    </label>
    <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <section className="min-w-0" aria-label="Procedimento sugerido">
        <h3 className="text-xl font-semibold text-bordeaux">{routine.title}</h3>
        <p className="mt-1 text-sm leading-6">{routine.objective}</p>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-border-muted pb-2">
          <h4 className="font-semibold">Checklist de conferência</h4>
          <span role="status" className="text-sm font-medium text-bordeaux">{checked.size} de {routine.tasks.length} conferidos</span>
        </div>
        <p className="mt-2 text-xs text-ink-charcoal/75">Marcação temporária desta sessão. Não conclui etapas de clientes ou processos.</p>
        <ul className="mt-2 divide-y divide-border-muted">
          {routine.tasks.map(({ role, text }, index) => <li key={text}>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3 text-sm">
              <input className="mt-1 h-5 w-5 shrink-0 accent-bordeaux" type="checkbox" checked={checked.has(index)} disabled={disabled} onChange={() => toggle(index)} />
              <span className="min-w-0"><span className="block text-xs font-semibold text-bordeaux">{role}</span>{text}</span>
            </label>
          </li>)}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={primary} disabled={disabled} onClick={() => onDraft({ stage, title: routine.title + " — modelo do escritório", guidance: routineGuidance(routine) })} type="button">Personalizar modelo</button>
          <button className={button} disabled={disabled} onClick={() => void copy()} type="button">Copiar checklist</button>
          <button className={button} disabled={disabled || checked.size === 0} onClick={() => {setChecked(new Set()); setStatus("Checklist reiniciado.");}} type="button">Reiniciar</button>
        </div>{status && <p className="mt-2 text-sm text-bordeaux" role="status">{status}</p>}
      </section>
      <section className="min-w-0 border-t border-border-muted pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0" aria-label="Entregas e registros">
        <h4 className="font-semibold text-bordeaux">Entrega esperada</h4><p className="mt-1 text-sm leading-6">{routine.output}</p>
        <h4 className="mt-4 font-semibold text-bordeaux">Quando encaminhar</h4><p className="mt-1 text-sm leading-6">{routine.exception}</p>
        <button className={button + " mt-3"} disabled={disabled} onClick={() => onNavigate(routine.module)} type="button">Abrir {moduleLabel[routine.module]}</button>
        <p className="mt-4 text-xs leading-5 text-ink-charcoal/75">Orientação adaptada ao escritório brasileiro, com referência a <a href={routineSource(routine)} target="_blank" rel="noreferrer" className="font-semibold underline">Claude for Legal</a>. O advogado decide e valida as providências. Nenhum prazo, protocolo, contato ou publicação é executado automaticamente.</p>
        <div className="mt-5 border-t border-border-muted pt-4">
          <h4 className="font-semibold text-bordeaux">Modelos salvos nesta etapa ({saved.length})</h4>
          {saved.length === 0 ? <p className="mt-2 text-sm">Nenhum modelo personalizado salvo.</p> : <ul className="mt-2 divide-y divide-border-muted">
            {saved.map(item => <li key={item.id} className="py-3">
              <h5 className="break-words text-sm font-semibold">{String(item.title)}</h5>
              <details className="mt-1 text-sm"><summary className="cursor-pointer text-bordeaux">Ver orientações</summary><p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere] text-ink-charcoal/80">{String(item.guidance || "Sem orientações.")}</p></details>
              <button type="button" disabled={disabled} className="mt-1 min-h-10 text-sm font-semibold text-bordeaux underline disabled:opacity-50" onClick={() => onEdit(item)}>Editar modelo</button>
            </li>)}
          </ul>}
        </div>
      </section>
    </div>
  </div>;
}
