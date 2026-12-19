"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/csr/BookOpenText";
import { BriefcaseIcon } from "@phosphor-icons/react/dist/csr/Briefcase";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { ChatCircleDotsIcon } from "@phosphor-icons/react/dist/csr/ChatCircleDots";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { FileTextIcon } from "@phosphor-icons/react/dist/csr/FileText";
import { FunnelSimpleIcon } from "@phosphor-icons/react/dist/csr/FunnelSimple";
import { PaperclipIcon } from "@phosphor-icons/react/dist/csr/Paperclip";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TerminalWindowIcon } from "@phosphor-icons/react/dist/csr/TerminalWindow";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { AppShell } from "../../components/layout/app-shell";
import { StatePanel } from "../../components/ui/states";
import { getStoredSessionToken } from "../../lib/auth";
import {
  CRM_DOCUMENT_ACCEPT,
  createCrmItem,
  downloadCrmDocumentFile,
  uploadCrmDocumentFile,
  updateCrmItem,
  listCrmItems,
  type CrmItem,
  type CrmSection
} from "../../lib/api-client";

type FieldType = "text" | "textarea" | "date" | "number" | "select";

type FieldConfig = {
  name: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  placeholder?: string;
};

type SectionConfig = {
  section: CrmSection;
  label: string;
  description: string;
  tableFields: string[];
  fields: FieldConfig[];
};

const sectionIcons = {
  leads: FunnelSimpleIcon,
  clients: UsersIcon,
  processes: BriefcaseIcon,
  documents: FileTextIcon,
  "message-templates": ChatCircleDotsIcon,
  "social-posts": CalendarDotsIcon,
  prompts: TerminalWindowIcon,
  playbook: BookOpenTextIcon
} satisfies Record<CrmSection, typeof FileTextIcon>;

const rowActionClass = "inline-flex items-center gap-2 text-left underline underline-offset-2 disabled:opacity-50";

const followUpLabels: Record<string, string> = {
  follow_up_1: "Follow up 1",
  follow_up_2: "Follow up 2",
  follow_up_3: "Follow up 3",
  concluido: "Concluído"
};

const clientStatusLabels: Record<string, string> = {
  aguardando_documentacao: "Aguardando documentação",
  cobrar_documentacao: "Cobrar documentação",
  documentacao_completa: "Documentação completa",
  ativo: "Ativo",
  encerrado: "Encerrado"
};

const processStatusLabels: Record<string, string> = {
  em_andamento: "Em andamento",
  concluido: "Concluído",
  fase_recursal: "Fase recursal"
};

const messageCategoryLabels: Record<string, string> = {
  follow_up: "Follow-up",
  primeiro_contato: "Primeiro contato",
  pos_reuniao: "Pós-reunião",
  whatsapp_objecao: "WhatsApp (objeções)",
  captacao: "Captação",
  remarketing: "Remarketing"
};

const socialNetworkLabels: Record<string, string> = {
  instagram_tiktok: "Instagram / TikTok",
  facebook: "Facebook"
};

const socialFormatLabels: Record<string, string> = {
  post: "Post",
  reels: "Reels",
  reels_lofi: "Reels lo-fi",
  story: "Stories"
};

const socialStatusLabels: Record<string, string> = {
  nao_iniciada: "Não iniciada",
  a_postar: "A postar",
  publicado: "Publicado"
};

const playbookStageLabels: Record<string, string> = {
  primeiro_contato: "Primeiro contato",
  primeira_reuniao: "Primeira reunião",
  primeira_reuniao_prospeccao: "Primeira reunião de prospecção",
  pos_contratacao: "Pós contratação / início do processo",
  acompanhamento_processo: "Acompanhamento do processo",
  audiencia_instrucao: "Audiência e fase de instrução",
  sentenca_encerramento: "Sentença / Encerramento",
  pos_venda: "Pós venda",
  mensagens_captacao: "Mensagens de captação",
  remarketing: "Remarketing"
};

function optionsFrom(labels: Record<string, string>) {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}

const sectionConfigs: SectionConfig[] = [
  {
    section: "leads",
    label: "Leads",
    description:
      "Registre novos contatos e acompanhe o retorno a cada pessoa.",
    tableFields: ["name", "phone", "practiceArea", "source", "followUpStage", "lastContactAt"],
    fields: [
      { name: "name", label: "Nome", type: "text" },
      { name: "phone", label: "Telefone", type: "text", placeholder: "(00) 00000-0000" },
      { name: "practiceArea", label: "Área", type: "text", placeholder: "Ex.: Reparadora" },
      { name: "source", label: "Origem", type: "text", placeholder: "Ex.: Indicação" },
      { name: "firstContactAt", label: "1º contato", type: "date" },
      { name: "lastContactAt", label: "Último contato", type: "date" },
      { name: "followUpStage", label: "Follow up", type: "select", options: optionsFrom(followUpLabels) },
      { name: "quotedValue", label: "Valor passado (R$)", type: "number" },
      { name: "notes", label: "OBS", type: "textarea" }
    ]
  },
  {
    section: "clients",
    label: "Clientes",
    description: "Clientes do escritório com status, área, valor e forma de pagamento.",
    tableFields: ["name", "status", "practiceArea", "value", "paymentMethod", "phone"],
    fields: [
      { name: "name", label: "Nome", type: "text" },
      { name: "status", label: "Status", type: "select", options: optionsFrom(clientStatusLabels) },
      { name: "practiceArea", label: "Área", type: "text" },
      { name: "value", label: "Valor (R$)", type: "number" },
      { name: "paymentMethod", label: "Forma de pagamento", type: "text", placeholder: "Ex.: PIX, Crédito 2x" },
      { name: "phone", label: "Telefone", type: "text" },
      { name: "notes", label: "OBS", type: "textarea" }
    ]
  },
  {
    section: "processes",
    label: "Processos",
    description:
      "Acompanhe a fase, o tribunal e os prazos de cada processo.",
    tableFields: ["clientName", "court", "caseNumber", "phase", "responseDeadline", "status"],
    fields: [
      { name: "clientName", label: "Nome do cliente", type: "text" },
      { name: "court", label: "Tribunal", type: "text", placeholder: "Ex.: TJMG" },
      { name: "caseNumber", label: "Número do processo", type: "text" },
      { name: "filedAt", label: "Data do ajuizamento", type: "date" },
      { name: "phase", label: "Fase processual", type: "text", placeholder: "Ex.: Inicial" },
      { name: "responseDeadline", label: "Prazo para manifestação", type: "date" },
      { name: "status", label: "Status", type: "select", options: optionsFrom(processStatusLabels) }
    ]
  },
  {
    section: "documents",
    label: "Documentos",
    description: "Documentos guardados de cada cliente, com observações para achar rápido quando precisar.",
    tableFields: ["clientName", "title", "attachment"],
    fields: [
      { name: "clientName", label: "Nome do cliente", type: "text" },
      { name: "title", label: "Documento", type: "text", placeholder: "Ex.: Procuração assinada" },
      { name: "notes", label: "Observação", type: "textarea" }
    ]
  },
  {
    section: "message-templates",
    label: "Mensagens",
    description:
      "Modelos de mensagens: follow-ups, primeiro contato, pós-reunião e respostas para objeções no WhatsApp.",
    tableFields: ["category", "title", "content"],
    fields: [
      { name: "category", label: "Categoria", type: "select", options: optionsFrom(messageCategoryLabels) },
      { name: "title", label: "Título", type: "text" },
      { name: "content", label: "Mensagem", type: "textarea" }
    ]
  },
  {
    section: "social-posts",
    label: "Redes sociais",
    description:
      "Planejamento de Instagram, TikTok e Facebook: pauta, data da postagem, status e legenda de cada conteúdo.",
    tableFields: ["title", "network", "format", "scheduledFor", "status"],
    fields: [
      { name: "network", label: "Rede", type: "select", options: optionsFrom(socialNetworkLabels) },
      { name: "format", label: "Formato", type: "select", options: optionsFrom(socialFormatLabels) },
      { name: "title", label: "Título", type: "text" },
      { name: "centralTheme", label: "Tema central", type: "text" },
      { name: "scheduledFor", label: "Data da postagem", type: "date" },
      { name: "status", label: "Status", type: "select", options: optionsFrom(socialStatusLabels) },
      { name: "caption", label: "Legenda", type: "textarea" },
      { name: "inspirationUrl", label: "Link de inspiração", type: "text", placeholder: "https://..." },
      { name: "notes", label: "Observações", type: "textarea" }
    ]
  },
  {
    section: "prompts",
    label: "Prompts de IA",
    description: "Prompts prontos para usar em IA: legendas, posts e ideias para as redes sociais do escritório.",
    tableFields: ["title", "purpose", "content"],
    fields: [
      { name: "title", label: "Título", type: "text" },
      { name: "purpose", label: "Para que serve", type: "text", placeholder: "Ex.: Escrever legenda de post" },
      { name: "content", label: "Prompt", type: "textarea" }
    ]
  },
  {
    section: "playbook",
    label: "Escritório Inteligente",
    description:
      "Orientações do que acontece dentro do escritório com o cliente, do primeiro contato ao pós venda.",
    tableFields: ["stage", "title", "guidance"],
    fields: [
      { name: "stage", label: "Etapa", type: "select", options: optionsFrom(playbookStageLabels) },
      { name: "title", label: "Título", type: "text" },
      { name: "guidance", label: "Orientações", type: "textarea" }
    ]
  }
];

const valueLabelMaps: Record<string, Record<string, string>> = {
  followUpStage: followUpLabels,
  status: { ...clientStatusLabels, ...processStatusLabels, ...socialStatusLabels },
  category: messageCategoryLabels,
  network: socialNetworkLabels,
  format: socialFormatLabels,
  stage: playbookStageLabels
};

function formatCell(field: string, value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  const labelMap = valueLabelMaps[field];
  if (labelMap && typeof value === "string" && labelMap[value]) {
    return labelMap[value];
  }

  if (field.toLowerCase().includes("value") && typeof value === "number") {
    return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  const text = String(value);
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

export function CrmScreen() {
  const [activeSection, setActiveSection] = useState<SectionConfig>(sectionConfigs[0]);
  const [items, setItems] = useState<CrmItem[]>([]);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [canWrite, setCanWrite] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const loadVersion = useRef(0);
  const formHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (formOpen) formHeading.current?.focus();
  }, [activeSection, editingId, formOpen]);


  const loadItems = useCallback(async (section: SectionConfig) => {
    const currentVersion = ++loadVersion.current;
    const token = getStoredSessionToken();
    setLoading(true);
    setLoadFailed(false);
    setError(null);

    try {
      const response = await listCrmItems(section.section, token);
      if (currentVersion === loadVersion.current) setItems(response.items);
    } catch (loadError) {
      if (currentVersion === loadVersion.current) {
        setLoadFailed(true);
        setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar os dados.");
      }
    } finally {
      if (currentVersion === loadVersion.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setCanWrite(Boolean(getStoredSessionToken()));
  }, []);

  useEffect(() => {
    void loadItems(activeSection);
  }, [activeSection, loadItems]);

  const fieldLabels = useMemo(() => {
    const labels: Record<string, string> = { attachment: "Arquivo" };
    for (const field of activeSection.fields) {
      labels[field.name] = field.label;
    }
    return labels;
  }, [activeSection]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const token = getStoredSessionToken();
    setSaving(true);
    setError(null);
    setFeedback(null);

    const body: Record<string, unknown> = {};
    for (const field of activeSection.fields) {
      const raw = (formValues[field.name] ?? "").trim();
      if (raw === "" && !editingId) continue;
      if (raw === "" && field.type === "select") continue;
      if (raw === "" && (field.type === "number" || field.type === "date")) {
        body[field.name] = null;
        continue;
      }
      body[field.name] = field.type === "number" ? Number(raw) : raw;
    }

    try {
      if (editingId) await updateCrmItem(activeSection.section, editingId, body, token);
      else await createCrmItem(activeSection.section, body, token);
      setFeedback(editingId ? "Alterações salvas." : "Registro criado com sucesso.");
      setEditingId(null);
      setFormOpen(false);
      setFormValues({});
      await loadItems(activeSection);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  function openSection(section: CrmSection, initial: Record<string, string> = {}) {
    const next = sectionConfigs.find((entry) => entry.section === section);
    if (!next) return;
    if (next !== activeSection) {
      ++loadVersion.current;
      setLoadFailed(false);
      setItems([]);
      setLoading(true);
    }
    setActiveSection(next);
    setFormOpen(false);
    setEditingId(null);
    setFormValues(initial);
    setFeedback(null);
    setError(null);
  }

  function editItem(item: CrmItem) {
    setEditingId(item.id);
    setFormValues(Object.fromEntries(activeSection.fields.map(({ name }) => [name, String(item[name] ?? "")])));
    setFeedback(null);
    setError(null);
    setFormOpen(true);
  }

  function handoff(section: CrmSection, initial: Record<string, string> = {}) {
    openSection(section, initial);
    setFormOpen(true);
  }

  async function handleFile(item: CrmItem, file?: File) {
    setFileBusy(true);
    setFeedback(null);
    setError(null);
    try {
      const token = getStoredSessionToken();
      if (file) {
        await uploadCrmDocumentFile(item.id, file, token);
        await loadItems(activeSection);
        setFeedback("Arquivo anexado.");
      } else {
        const { blob, filename } = await downloadCrmDocumentFile(item.id, token);
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
      }
    } catch (fileError) {
      setError(fileError instanceof Error ? fileError.message : "Não foi possível acessar o arquivo.");
    } finally {
      setFileBusy(false);
    }
  }

  return (
    <AppShell
      description="Acompanhe os contatos, clientes e processos do seu escritório."
      title="CRM do escritório"
    >
      <nav aria-label="Seções do CRM" className="grid grid-cols-2 gap-1 border-b border-border-muted pb-3 sm:grid-cols-4 lg:flex lg:flex-wrap">
        {sectionConfigs.map((config) => {
          const Icon = sectionIcons[config.section];
          return <button
            key={config.section}
            className={
              config.section === activeSection.section
                ? "inline-flex min-h-11 min-w-0 items-center gap-2 rounded-md bg-bordeaux px-3 py-2 text-left text-sm font-semibold text-white"
                : "inline-flex min-h-11 min-w-0 items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium text-bordeaux hover:bg-white"
            }
            onClick={() => openSection(config.section)}
            type="button"
            disabled={fileBusy || saving}
            aria-pressed={config.section === activeSection.section}
          >
            <Icon aria-hidden="true" size={18} weight="regular" className="shrink-0" />
            {config.label}
          </button>;
        })}
      </nav>

      <div className="mt-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl text-bordeaux">{activeSection.label}</h2>
          <p className="mt-1 text-sm leading-6 text-ink-charcoal/80">{activeSection.description}</p>
        </div>
        {canWrite && !formOpen && <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-md bg-bordeaux px-4 text-sm font-semibold text-white"
          disabled={saving || fileBusy} onClick={() => { openSection(activeSection.section); setFormOpen(true); }}>
          <PlusIcon aria-hidden="true" size={18} /> Novo registro
        </button>}
      </div>

      {error ? (
        <div className="mt-6">
          <StatePanel description={error} title={loadFailed ? "Não foi possível carregar os registros" : "Não foi possível concluir a ação"} tone="danger" action={loadFailed && <button type="button" className="font-semibold underline" onClick={() => void loadItems(activeSection)}>Tentar novamente</button>} />
        </div>
      ) : null}
      {feedback ? (
        <p role="status" className="mt-4 border-l-2 border-success-deep px-3 py-2 text-sm font-semibold text-success-deep">
          {feedback}
        </p>
      ) : null}

      {canWrite && formOpen ? (
        <form
          className="mt-5 grid gap-4 rounded-lg border border-border-muted bg-white p-4 sm:p-5 md:grid-cols-2"
          onSubmit={handleSubmit}
        >
          <h3 ref={formHeading} tabIndex={-1} className="font-serif text-xl text-bordeaux md:col-span-2">
            {editingId ? "Editar registro" : "Novo registro"}
          </h3>
          {activeSection.section === "documents" && <p className="text-sm md:col-span-2">Crie o registro e anexe o arquivo na linha do documento. PDF, PNG, JPG ou DOCX, até 15 MB.</p>}
          {activeSection.fields.map((field) => (
            <label key={field.name} className={field.type === "textarea" ? "grid gap-1 text-sm md:col-span-2" : "grid gap-1 text-sm"}>
              <span className="font-semibold text-ink-charcoal/80">{field.label}</span>
              {field.type === "textarea" ? (
                <textarea
                  className="min-w-0 rounded-md border border-border-muted bg-white px-3 py-2.5 text-base"
                  onChange={(event) => setFormValues((current) => ({ ...current, [field.name]: event.target.value }))}
                  placeholder={field.placeholder}
                  rows={3}
                  value={formValues[field.name] ?? ""}
                />
              ) : field.type === "select" ? (
                <select
                  aria-label={field.label}
                  className="min-w-0 rounded-md border border-border-muted bg-white px-3 py-2.5 text-base"
                  onChange={(event) => setFormValues((current) => ({ ...current, [field.name]: event.target.value }))}
                  value={formValues[field.name] ?? ""}
                >
                  <option value="">Selecionar…</option>
                  {field.options?.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="min-w-0 rounded-md border border-border-muted bg-white px-3 py-2.5 text-base"
                  min={field.type === "number" ? 0 : undefined}
                  onChange={(event) => setFormValues((current) => ({ ...current, [field.name]: event.target.value }))}
                  placeholder={field.placeholder}
                  step={field.type === "number" ? "0.01" : undefined}
                  type={field.type}
                  value={formValues[field.name] ?? ""}
                />
              )}
            </label>
          ))}
          <div className="md:col-span-2">
            <button
              className="inline-flex items-center gap-2 rounded-md bg-bordeaux px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              disabled={saving}
              type="submit"
            >
              {editingId ? <PencilSimpleIcon aria-hidden="true" size={18} /> : <PlusIcon aria-hidden="true" size={18} />}
              {saving ? "Salvando…" : editingId ? "Salvar alterações" : "Adicionar"}
            </button>
            <button type="button" disabled={saving} className="ml-3 min-h-11 text-sm text-bordeaux underline" onClick={() => openSection(activeSection.section)}>Cancelar</button>
          </div>
        </form>
      ) : !canWrite ? (
        <p className="mt-6 rounded-2xl border border-border-muted bg-surface-warm/60 px-4 py-3 text-sm text-ink-charcoal/70">
          Entre na sua conta para acessar seu CRM.
        </p>
      ) : null}

      {canWrite && !loadFailed && <section className="mt-5 overflow-x-auto rounded-lg border border-border-muted bg-white">
        {loading ? (
          <p className="p-5 text-sm text-ink-charcoal/70">Carregando…</p>
        ) : items.length === 0 ? (
          <p className="p-5 text-sm text-ink-charcoal/70">
            Nenhum registro nesta seção.
          </p>
        ) : (
          <table role="table" className="block w-full text-left text-sm md:table md:min-w-[640px]">
            <thead role="rowgroup" className="sr-only md:not-sr-only md:table-header-group">
              <tr role="row" className="border-b border-border-muted text-xs text-ink-charcoal/75">
                {activeSection.tableFields.map((field) => (
                  <th role="columnheader" key={field} className="px-4 py-3 font-semibold">
                    {fieldLabels[field] ?? field}
                  </th>
                ))}
                {canWrite && <th role="columnheader" className="px-4 py-3 font-semibold">Ações</th>}
              </tr>
            </thead>
            <tbody role="rowgroup" className="block md:table-row-group">
              {items.map((item) => (
                <tr role="row" key={item.id} className="block border-b border-border-muted/60 py-2 align-top last:border-0 md:table-row md:py-0">
                  {activeSection.tableFields.map((field) => (
                    <td role="cell" key={field} className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1 break-words px-4 py-2 md:table-cell md:py-3">
                      <span aria-hidden="true" className="w-24 shrink-0 text-xs font-semibold text-ink-charcoal/70 md:hidden">{fieldLabels[field] ?? field}</span>
                      <div className="min-w-0 break-words">
                      {field === "attachment" ? (
                        <div className="grid gap-2">
                          {item.hasFile ? (
                            <button type="button" disabled={fileBusy} className={`${rowActionClass} font-semibold text-bordeaux`} onClick={() => void handleFile(item)}><DownloadSimpleIcon aria-hidden="true" size={17} />Baixar arquivo</button>
                          ) : (
                            <label className="inline-flex w-fit cursor-pointer items-center gap-2 min-h-10 rounded-md border border-border-muted px-3 py-1.5 text-sm font-semibold text-bordeaux focus-within:ring-2 focus-within:ring-bordeaux">
                              <PaperclipIcon aria-hidden="true" size={17} />
                              <span>Anexar arquivo</span>
                              <input className="sr-only" type="file" disabled={fileBusy} accept={CRM_DOCUMENT_ACCEPT}
                                onChange={(event) => {
                                  const file = event.currentTarget.files?.[0];
                                  event.currentTarget.value = "";
                                  if (file) void handleFile(item, file);
                                }} />
                            </label>
                          )}
                        </div>
                      ) : formatCell(field, item[field])}
                      </div>
                    </td>
                  ))}
                  {canWrite && (
                    <td role="cell" className="block px-4 py-2 md:table-cell md:py-3">
                      <div className="grid gap-2 text-bordeaux">
                        <button type="button" disabled={saving || fileBusy} onClick={() => editItem(item)} className={rowActionClass}><PencilSimpleIcon aria-hidden="true" size={17} />Editar</button>
                        {activeSection.section === "leads" && <button type="button" className={rowActionClass} onClick={() => handoff("clients", { name: String(item.name), phone: String(item.phone ?? ""), practiceArea: String(item.practiceArea ?? ""), value: String(item.quotedValue ?? "") })}><ArrowRightIcon aria-hidden="true" size={17} />Preparar cadastro do cliente</button>}
                        {activeSection.section === "clients" && <>
                          <button type="button" className={rowActionClass} onClick={() => handoff("processes", { clientName: String(item.name) })}><ArrowRightIcon aria-hidden="true" size={17} />Preparar processo</button>
                          <button type="button" className={rowActionClass} onClick={() => handoff("documents", { clientName: String(item.name) })}><ArrowRightIcon aria-hidden="true" size={17} />Preparar documento</button>
                        </>}
                        {activeSection.section === "processes" && item.status === "concluido" && <button type="button" className={rowActionClass} onClick={() => handoff("playbook")}><ArrowRightIcon aria-hidden="true" size={17} />Consultar pós-venda no playbook</button>}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>}
    </AppShell>
  );
}
