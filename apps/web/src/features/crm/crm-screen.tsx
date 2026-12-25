"use client";

import Link from "next/link";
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
import { SocialPlanner } from "./social-planner";
import { PromptLibrary } from "./prompt-library";
import { OfficePlaybook } from "./office-playbook";
import type { CrmPlaybookStage } from "@similiaria/domain";
import { AppShell } from "../../components/layout/app-shell";
import { StatePanel } from "../../components/ui/states";
import { getStoredSessionToken } from "../../lib/auth";
import {
  CRM_DOCUMENT_ACCEPT,
  createCrmItem,
  getCrmClientOverview,
  downloadCrmDocumentFile,
  uploadCrmDocumentFile,
  updateCrmItem,
  listCrmItems,
  type CrmItem,
  type CrmSection
} from "../../lib/api-client";
import { brasiliaDay, deadlineLabels, displayCrmDate, hasDraftPlaceholders, messageDrafts, processDeadline, type DeadlineGroup, clientHasPendingDocuments, leadDashboard, leadMatches, leadQueue, leadQueueLabels, leadStageLabels, type LeadQueue, type LeadStage } from "./workflows";

type FieldType = "text" | "textarea" | "date" | "number" | "select";

type FieldConfig = {
  name: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  placeholder?: string;
  maxLength?: number;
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

const followUpLabels = leadStageLabels;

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
      "Organize os contatos por etapa e saiba quem precisa de retorno.",
    tableFields: ["name", "phone", "practiceArea", "followUpStage", "nextContactAt"],
    fields: [
      { name: "name", label: "Nome", type: "text" },
      { name: "phone", label: "Telefone", type: "text", placeholder: "(00) 00000-0000" },
      { name: "practiceArea", label: "Área", type: "text", placeholder: "Ex.: Reparadora" },
      { name: "source", label: "Origem", type: "text", placeholder: "Ex.: Indicação" },
      { name: "firstContactAt", label: "1º contato", type: "date" },
      { name: "lastContactAt", label: "Último contato", type: "date" },
      { name: "followUpStage", label: "Etapa", type: "select", options: optionsFrom(followUpLabels) },
      { name: "nextContactAt", label: "Próximo retorno", type: "date" },
      { name: "nextAction", label: "Próxima ação", type: "text", placeholder: "Ex.: Confirmar horário de atendimento", maxLength: 300 },
      { name: "quotedValue", label: "Valor passado (R$)", type: "number" },
      { name: "notes", label: "OBS", type: "textarea" }
    ]
  },
  {
    section: "clients",
    label: "Clientes",
    description: "Organize o atendimento, as pendências documentais e os processos de cada cliente.",
    tableFields: ["name", "status", "practiceArea", "phone", "pendingDocuments"],
    fields: [
      { name: "name", label: "Nome", type: "text" },
      { name: "status", label: "Status", type: "select", options: optionsFrom(clientStatusLabels) },
      { name: "practiceArea", label: "Área", type: "text" },
      { name: "value", label: "Valor (R$)", type: "number" },
      { name: "paymentMethod", label: "Forma de pagamento", type: "text", placeholder: "Ex.: PIX, Crédito 2x" },
      { name: "phone", label: "Telefone", type: "text" },
      { name: "intakeSummary", label: "Resumo do atendimento", type: "textarea", maxLength: 5000, placeholder: "Demanda apresentada e informações confirmadas" },
      { name: "pendingDocuments", label: "Documentos pendentes", type: "textarea", maxLength: 5000, placeholder: "Liste somente os documentos solicitados e ainda não recebidos" },
      { name: "notes", label: "Observações", type: "textarea" }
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
      { name: "deadlineSource", label: "Fonte do prazo", type: "text", placeholder: "Ex.: Intimação do tribunal, evento 12" },
      { name: "deadlineOwner", label: "Responsável pelo prazo", type: "text", placeholder: "Ex.: Equipe do contencioso" },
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
      "Prepare mensagens de atendimento a partir de modelos. Revise o texto antes de copiar; o CRM não envia mensagens.",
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
      "Planeje pautas, roteiros e legendas por data, rede e formato.",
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
      { name: "notes", label: "Roteiro e observações", type: "textarea", placeholder: "Estrutura do conteúdo e notas internas" }
    ]
  },
  {
    section: "prompts",
    label: "Prompts de IA",
    description: "Biblioteca de modelos jurídicos e prompts personalizados, com prévia e cópia local.",
    tableFields: ["title", "purpose", "content"],
    fields: [
      { name: "title", label: "Título", type: "text", maxLength: 300 },
      { name: "purpose", label: "Para que serve", type: "text", placeholder: "Ex.: Organizar cronologia do caso", maxLength: 300 },
      { name: "content", label: "Prompt", type: "textarea", maxLength: 5000, placeholder: "Use {{campo}} para criar campos preenchíveis" }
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
  const [deadlineFilter, setDeadlineFilter] = useState<DeadlineGroup | "all">("all");
  const [clientFilter, setClientFilter] = useState("all");
  const [clientQuery, setClientQuery] = useState("");
  const [selectedClient, setSelectedClient] = useState<CrmItem | null>(null);
  const [clientOverview, setClientOverview] = useState<Awaited<ReturnType<typeof getCrmClientOverview>> | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [overviewRetry, setOverviewRetry] = useState(0);
  const [clientOptions, setClientOptions] = useState<CrmItem[]>([]);
  const [clientOptionsState, setClientOptionsState] = useState<"loading" | "ready" | "error">("loading");
  const [clientOptionsRetry, setClientOptionsRetry] = useState(0);
  const [leadStage, setLeadStage] = useState<LeadStage | "all">("all");
  const [leadQueueFilter, setLeadQueueFilter] = useState<LeadQueue | "all">("all");
  const [leadQuery, setLeadQuery] = useState("");
  const [today, setToday] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [playbookFocus, setPlaybookFocus] = useState<CrmPlaybookStage | null>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);
  const leadView = activeSection.section === "leads";
  const clientView = activeSection.section === "clients";
  const processView = activeSection.section === "processes";
  const messageView = activeSection.section === "message-templates";
  const promptView = activeSection.section === "prompts";
  const playbookView = activeSection.section === "playbook";
  const documentView = activeSection.section === "documents";
  const linkedView = processView || documentView;

  useEffect(() => {
    if (!linkedView || !formOpen || !canWrite) return;
    let active = true;
    setClientOptionsState("loading");
    setClientOptions([]);
    listCrmItems("clients", getStoredSessionToken()).then(({ items }) => {
      if (active) { setClientOptions(items); setClientOptionsState("ready"); }
    }).catch(() => { if (active) setClientOptionsState("error"); });
    return () => { active = false; };
  }, [linkedView, formOpen, canWrite, activeSection.section, clientOptionsRetry]);

  useEffect(() => {
    if (!clientView || !selectedClient) return;
    let active = true;
    setClientOverview(null);
    setOverviewError("");
    getCrmClientOverview(selectedClient.id, getStoredSessionToken()).then((overview) => {
      if (active) setClientOverview(overview);
    }).catch((error) => {
      if (active) setOverviewError(error instanceof Error ? error.message : "Não foi possível carregar a ficha.");
    });
    return () => { active = false; };
  }, [clientView, selectedClient, overviewRetry]);


  useEffect(() => {
    if (!processView && !leadView) return;
    const refresh = () => setToday(brasiliaDay());
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [processView, leadView]);

  const processRows = useMemo(() => {
    if (!processView || !today) return null;
    const groups = Object.keys(deadlineLabels) as DeadlineGroup[];
    const rows = items.map((item) => ({ item, group: processDeadline(item.responseDeadline, item.status, today) }));
    rows.sort((a, b) => groups.indexOf(a.group) - groups.indexOf(b.group)
      || (String(a.item.responseDeadline ?? "")).localeCompare(String(b.item.responseDeadline ?? "")));
    const counts = Object.fromEntries(groups.map((key) => [key, 0])) as Record<DeadlineGroup, number>;
    for (const { group } of rows) counts[group] += 1;
    return { rows, counts };
  }, [items, processView, today]);

  const leadRows = useMemo(() => leadView && today ? leadDashboard(items, today) : null, [items, leadView, today]);

  const visibleItems = leadRows
    ? leadRows.rows.filter(({ item, group }) => (leadStage === "all" || item.followUpStage === leadStage)
      && (leadQueueFilter === "all" || group === leadQueueFilter) && leadMatches(item, leadQuery)).map(({ item }) => item)
    : clientView
    ? items.filter((item) => (clientFilter === "all" || (clientFilter === "pending" ? clientHasPendingDocuments(item) : item.status === clientFilter))
      && leadMatches(item, clientQuery))
    : processRows
    ? processRows.rows.filter(({ group }) => deadlineFilter === "all" || group === deadlineFilter).map(({ item }) => item)
    : items;

  async function copyMessageDraft() {
    const content = (formValues.content ?? "").trim();
    if (!content || hasDraftPlaceholders(content)) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopyStatus("Rascunho copiado. Nenhuma mensagem foi enviada.");
    } catch {
      messageField.current?.focus();
      messageField.current?.select();
      setCopyStatus("Não foi possível copiar automaticamente. Copie o texto selecionado.");
    }
  }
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

    if (linkedView) body.clientId = formValues.clientId || null;

    try {
      if (editingId) await updateCrmItem(activeSection.section, editingId, body, token);
      else await createCrmItem(activeSection.section, body, token);
      setFeedback(editingId ? "Alterações salvas." : "Registro criado com sucesso.");
      if (playbookView && typeof body.stage === "string") setPlaybookFocus(body.stage as CrmPlaybookStage);
      if (leadView) { setLeadStage("all"); setLeadQueueFilter("all"); setLeadQuery(""); }
      if (clientView) { setClientFilter("all"); setClientQuery(""); }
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
    if (section !== "playbook") setPlaybookFocus(null);
    setSelectedClient(null);
    setClientOverview(null);
    setOverviewError("");
    if (next !== activeSection) {
      setClientFilter("all");
      setClientQuery("");
      setLeadStage("all");
      setLeadQueueFilter("all");
      setLeadQuery("");
    }
    setDeadlineFilter("all");
    setCopyStatus("");
    setFormOpen(false);
    setEditingId(null);
    setFormValues(initial);
    setFeedback(null);
    setError(null);
  }

  function editItem(item: CrmItem) {
    setCopyStatus("");
    setEditingId(item.id);
    setSelectedClient(null);
    setFormValues({
      ...Object.fromEntries(activeSection.fields.map(({ name }) => [name, String(item[name] ?? "")])),
      ...(linkedView ? { clientId: String(item.clientId ?? "") } : {})
    });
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
        {canWrite && !formOpen && activeSection.section !== "social-posts" && <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-md bg-bordeaux px-4 text-sm font-semibold text-white"
          disabled={saving || fileBusy} onClick={() => { openSection(activeSection.section); setFormOpen(true); }}>
          <PlusIcon aria-hidden="true" size={18} /> {leadView ? "Novo lead" : clientView ? "Novo cliente" : promptView || playbookView ? "Novo modelo" : "Novo registro"}
        </button>}
      </div>

      {canWrite && activeSection.section === "social-posts" && <Link href="/crm/reels" className="mt-4 inline-flex min-h-11 items-center rounded-md border border-bordeaux px-4 text-sm font-semibold text-bordeaux">Criar Reel</Link>}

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

      {canWrite && clientView && !loading && !loadFailed && !formOpen && !selectedClient && (
        <section aria-label="Acompanhamento de clientes" className="mt-5 border-y border-border-muted py-4">
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <span><strong className="text-bordeaux">{items.length}</strong> {items.length === 1 ? "cliente" : "clientes"}</span>
            <span><strong className="text-bordeaux">{items.filter(clientHasPendingDocuments).length}</strong> com pendências documentais</span>
            <span><strong className="text-bordeaux">{items.filter((item) => item.status === "ativo").length}</strong> em atendimento</span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1 text-sm font-medium">Buscar cliente
              <input type="search" className="min-h-11 min-w-0 rounded-md border border-border-muted bg-white px-3 text-base" placeholder="Nome, telefone ou área" value={clientQuery} onChange={(event) => setClientQuery(event.target.value)} />
            </label>
            <label className="grid min-w-0 gap-1 text-sm font-medium">Filtrar clientes
              <select className="min-h-11 min-w-0 rounded-md border border-border-muted bg-white px-3 text-sm" value={clientFilter} onChange={(event) => setClientFilter(event.target.value)}>
                <option value="all">Todos os clientes</option>
                <option value="pending">Com pendências documentais</option>
                {Object.entries(clientStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <p className="mt-2 text-sm text-ink-charcoal/75" role="status">Exibindo {visibleItems.length} de {items.length}.</p>
        </section>
      )}

      {canWrite && clientView && selectedClient && !formOpen && (
        <section className="mt-5 rounded-lg border border-border-muted bg-white p-4 sm:p-6" aria-label="Ficha do cliente">
          <button type="button" className="mb-4 text-sm font-semibold text-bordeaux underline" onClick={() => { setSelectedClient(null); setClientOverview(null); }}>Voltar à lista de clientes</button>
          <h3 className="font-serif text-2xl text-bordeaux [overflow-wrap:anywhere]">{String(selectedClient.name)}</h3>
          {overviewError ? <p role="alert" className="mt-3 text-sm text-bordeaux">{overviewError} <button type="button" className="underline" onClick={() => setOverviewRetry((value) => value + 1)}>Tentar novamente</button></p> : !clientOverview ? <p role="status" className="mt-3 text-sm">Carregando ficha…</p> : (
            <div className="mt-4 grid gap-5 [overflow-wrap:anywhere]">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {["status", "practiceArea", "phone", "value", "paymentMethod"].map((field) => <div key={field}><dt className="font-semibold text-ink-charcoal/75">{fieldLabels[field]}</dt><dd>{formatCell(field, clientOverview.client[field])}</dd></div>)}
              </dl>
              <div className="border-t border-border-muted pt-4">
                <h4 className="font-semibold text-bordeaux">Resumo do atendimento</h4>
                <p className="mt-1 whitespace-pre-wrap text-sm">{String(clientOverview.client.intakeSummary || "Nenhum resumo registrado.")}</p>
                <h4 className="mt-4 font-semibold text-bordeaux">Documentos pendentes</h4>
                <p className="mt-1 whitespace-pre-wrap text-sm">{String(clientOverview.client.pendingDocuments || "Nenhuma pendência detalhada. Confira o status da documentação.")}</p>
                {Boolean(clientOverview.client.notes) && <><h4 className="mt-4 font-semibold text-bordeaux">Observações</h4><p className="mt-1 whitespace-pre-wrap text-sm">{String(clientOverview.client.notes)}</p></>}
              </div>
              <div className="border-t border-border-muted pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold text-bordeaux">Processos vinculados ({clientOverview.processes.length})</h4>
                  <button type="button" className={`${rowActionClass} text-bordeaux`} onClick={() => handoff("processes", { clientId: selectedClient.id, clientName: String(selectedClient.name) })}>Preparar processo</button>
                </div>
                {clientOverview.processes.length ? <ul className="mt-2 divide-y divide-border-muted">{clientOverview.processes.map((process) => <li key={process.id} className="py-2 text-sm"><strong>{String(process.caseNumber || "Processo sem número")}</strong><p>{[process.court, process.phase, formatCell("status", process.status)].filter(Boolean).join(" / ")}</p><p>Prazo: {displayCrmDate(process.responseDeadline)}</p></li>)}</ul> : <p className="mt-2 text-sm text-ink-charcoal/75">Nenhum processo vinculado.</p>}
              </div>
              <div className="border-t border-border-muted pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold text-bordeaux">Documentos vinculados ({clientOverview.documents.length})</h4>
                  <button type="button" className={`${rowActionClass} text-bordeaux`} onClick={() => handoff("documents", { clientId: selectedClient.id, clientName: String(selectedClient.name) })}>Preparar documento</button>
                </div>
                {clientOverview.documents.length ? <ul className="mt-2 divide-y divide-border-muted">{clientOverview.documents.map((doc) => <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>{String(doc.title)}<span className="block text-xs text-ink-charcoal/75">{doc.hasFile ? "Arquivo anexado" : "Aguardando arquivo"}</span></span>{Boolean(doc.hasFile) && <button type="button" disabled={fileBusy} className={rowActionClass} onClick={() => void handleFile(doc)}>Baixar arquivo</button>}</li>)}</ul> : <p className="mt-2 text-sm text-ink-charcoal/75">Nenhum documento vinculado.</p>}
              </div>
              <p className="text-xs text-ink-charcoal/75">Registros antigos sem vínculo não são associados pelo nome. Para associá-los, edite o processo ou documento e selecione o cliente cadastrado.</p>
              <button type="button" className="w-fit rounded-md bg-bordeaux px-4 py-2.5 text-sm font-semibold text-white" onClick={() => editItem(clientOverview.client)}>Editar cliente</button>
            </div>
          )}
        </section>
      )}

      {canWrite && !loading && !loadFailed && leadRows && !formOpen && (
        <section aria-label="Funil de acompanhamento" className="mt-5 border-y border-border-muted py-4">
          <h3 className="text-sm font-semibold text-bordeaux">Etapas do funil</h3>
          <div className="mt-2 grid grid-cols-2 gap-1 sm:grid-cols-5">
            {(["all", ...Object.keys(leadStageLabels)] as ("all" | LeadStage)[]).map((stage) => (
              <button key={stage} type="button" aria-pressed={leadStage === stage}
                className="flex min-h-12 min-w-0 flex-wrap items-center justify-between gap-x-2 rounded-md border border-transparent px-3 py-2 text-left text-sm hover:bg-white aria-pressed:border-bordeaux aria-pressed:bg-white aria-pressed:text-bordeaux"
                onClick={() => setLeadStage(stage)}>
                <span className="font-medium">{stage === "all" ? "Todos" : leadStageLabels[stage]}</span>
                <span className="text-base font-semibold tabular-nums">{stage === "all" ? items.length : leadRows.stageCounts[stage]}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1 text-sm font-medium">
              Buscar lead
              <input className="min-h-11 min-w-0 rounded-md border border-border-muted bg-white px-3 text-base"
                type="search" placeholder="Nome, telefone, área ou origem" value={leadQuery} onChange={(event) => setLeadQuery(event.target.value)} />
            </label>
            <label className="grid min-w-0 gap-1 text-sm font-medium">
              Filtrar por retorno
              <select className="min-h-11 min-w-0 rounded-md border border-border-muted bg-white px-3 text-sm"
                value={leadQueueFilter} onChange={(event) => setLeadQueueFilter(event.target.value as LeadQueue | "all")}>
                <option value="all">Todos os retornos</option>
                {(Object.keys(leadQueueLabels) as LeadQueue[]).map((group) => <option key={group} value={group}>{leadQueueLabels[group]} ({leadRows.counts[group]})</option>)}
              </select>
            </label>
          </div>
          <p className="mt-3 text-sm text-ink-charcoal/80" role="status">
            <strong className="text-bordeaux">{leadRows.counts.overdue} {leadRows.counts.overdue === 1 ? "retorno atrasado" : "retornos atrasados"}</strong>, {leadRows.counts.today} hoje e {leadRows.counts.unscheduled} sem data. Exibindo {visibleItems.length} de {items.length}.
          </p>
          <p className="mt-1 text-xs text-ink-charcoal/75">A prioridade segue a data que você cadastrou, no horário de Brasília. Nenhuma mensagem é enviada automaticamente.</p>
        </section>
      )}
      {canWrite && !loading && !loadFailed && processRows && (
        <div className="mt-5 border-y border-border-muted py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-charcoal/80">
              <strong className="text-bordeaux">{processRows.counts.overdue} vencido(s)</strong>
              {" · "}{processRows.counts.today} hoje{" · "}{processRows.counts.week} nos próximos 7 dias
            </p>
            <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              Filtrar por prazo
              <select
                className="min-h-11 max-w-full rounded-md border border-border-muted bg-white px-2 text-sm"
                value={deadlineFilter}
                onChange={(event) => setDeadlineFilter(event.target.value as DeadlineGroup | "all")}
              >
                <option value="all">Todos os processos</option>
                {(Object.keys(deadlineLabels) as DeadlineGroup[]).map((key) => (
                  <option key={key} value={key}>{deadlineLabels[key]} ({processRows.counts[key]})</option>
                ))}
              </select>
            </label>
          </div>
          <p className="mt-2 text-xs text-ink-charcoal/75">
            Alertas pela data cadastrada, em dias corridos e no horário de Brasília. Confira a data na fonte oficial; o CRM não calcula prazos judiciais.
          </p>
        </div>
      )}
      {canWrite && documentView && <p className="mt-4 text-sm text-ink-charcoal/80">
        PDF, PNG, JPG ou DOCX, até 15 MB. Anexos do CRM ficam privados e não entram na busca de laudos nem passam por OCR.
      </p>}
      {canWrite && messageView && !formOpen && (
        <div className="mt-4 flex flex-wrap gap-2" aria-label="Modelos para começar">
          {messageDrafts.map(({ category, title, content }) => (
            <button key={title} type="button" className="min-h-11 rounded-md border border-border-muted bg-white px-3 text-sm font-semibold text-bordeaux hover:underline"
              disabled={saving || fileBusy} onClick={() => handoff("message-templates", { category, title, content })}>{title}</button>
          ))}
        </div>
      )}

      {canWrite && formOpen ? (
        <form
          className="mt-5 grid gap-4 rounded-lg border border-border-muted bg-white p-4 sm:p-5 md:grid-cols-2"
          onSubmit={handleSubmit}
        >
          <h3 ref={formHeading} tabIndex={-1} className="font-serif text-xl text-bordeaux md:col-span-2">
            {clientView ? (editingId ? "Editar cliente" : "Novo cliente") : leadView ? (editingId ? "Editar lead" : "Novo lead") : promptView ? (editingId ? "Editar modelo" : "Novo modelo de prompt") : editingId ? "Editar registro" : messageView ? "Rascunho de mensagem" : "Novo registro"}
          </h3>
          {leadView && <p className="text-sm md:col-span-2">Preencha o próximo retorno e a ação que deseja realizar. A etapa é atualizada por você; concluir não converte o lead em cliente automaticamente.</p>}
          {documentView && <p className="text-sm md:col-span-2">Salve o registro e use “Anexar arquivo” na lista.</p>}
          {promptView && <p className="text-sm md:col-span-2">Use campos como {"{{contexto}}"} para criar um modelo reutilizável. Não guarde dados de clientes no modelo.</p>}
          {messageView && <p className="text-sm md:col-span-2">
            Preencha os campos entre colchetes antes de copiar. Só salve se quiser guardar um modelo reutilizável e não inclua dados pessoais nele.
          </p>}
          {linkedView && <div className="grid min-w-0 gap-1 text-sm md:col-span-2">
            <label htmlFor="linked-client" className="font-semibold text-ink-charcoal/80">Cliente cadastrado (opcional)</label>
            <select id="linked-client" className="min-h-11 min-w-0 rounded-md border border-border-muted bg-white px-3 text-sm" disabled={clientOptionsState !== "ready"} value={formValues.clientId ?? ""} onChange={(event) => {
              const client = clientOptions.find((item) => item.id === event.target.value);
              setFormValues((current) => ({ ...current, clientId: event.target.value, ...(client ? { clientName: String(client.name) } : {}) }));
            }}>
              <option value="">Sem vínculo (informar nome)</option>
              {formValues.clientId && !clientOptions.some((client) => client.id === formValues.clientId) && <option value={formValues.clientId}>{formValues.clientName || "Cliente vinculado"}</option>}
              {clientOptions.map((client) => <option key={client.id} value={client.id}>{String(client.name)}{client.phone ? " / " + String(client.phone) : ""}</option>)}
            </select>
            {clientOptionsState === "loading" && <p>Carregando clientes…</p>}
            {clientOptionsState === "error" && <p role="alert">Não foi possível listar clientes. <button type="button" className="underline" onClick={() => setClientOptionsRetry((value) => value + 1)}>Tentar novamente</button></p>}
          </div>}
          {activeSection.fields.map((field) => (
            <label key={field.name} className={field.type === "textarea" ? "grid gap-1 text-sm md:col-span-2" : "grid gap-1 text-sm"}>
              <span className="font-semibold text-ink-charcoal/80">{field.label}</span>
              {field.type === "textarea" ? (
                <textarea
                  aria-label={field.label}
                  className="min-w-0 rounded-md border border-border-muted bg-white px-3 py-2.5 text-base"
                  onChange={(event) => {
                    if (messageView) setCopyStatus("");
                    setFormValues((current) => ({ ...current, [field.name]: event.target.value }));
                  }}
                  ref={messageView && field.name === "content" ? messageField : undefined}
                  placeholder={field.placeholder}
                  maxLength={field.maxLength}
                  rows={promptView ? 10 : messageView ? 5 : 3}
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
                  readOnly={linkedView && field.name === "clientName" && Boolean(formValues.clientId)}
                  min={field.type === "number" ? 0 : undefined}
                  maxLength={field.maxLength}
                  onChange={(event) => setFormValues((current) => ({ ...current, [field.name]: event.target.value }))}
                  placeholder={field.placeholder}
                  step={field.type === "number" ? "0.01" : undefined}
                  type={field.type}
                  value={formValues[field.name] ?? ""}
                />
              )}
            </label>
          ))}
          <div className="flex flex-wrap items-center gap-3 md:col-span-2">
            {messageView && <button type="button" className="min-h-11 rounded-md bg-bordeaux px-4 text-sm font-semibold text-white disabled:opacity-50"
              disabled={saving || !(formValues.content ?? "").trim() || hasDraftPlaceholders(formValues.content ?? "")}
              onClick={() => void copyMessageDraft()}>Copiar rascunho</button>}
            <button
              className={messageView ? "min-h-11 rounded-md border border-border-muted px-3 text-sm font-semibold text-bordeaux disabled:opacity-60" : "inline-flex items-center gap-2 rounded-md bg-bordeaux px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"}
              disabled={saving}
              type="submit"
            >
              {!messageView && (editingId ? <PencilSimpleIcon aria-hidden="true" size={18} /> : <PlusIcon aria-hidden="true" size={18} />)}
              {saving ? "Salvando…" : editingId ? "Salvar alterações" : messageView ? "Salvar como modelo" : "Adicionar"}
            </button>
            <button type="button" disabled={saving} className="min-h-11 text-sm text-bordeaux underline" onClick={() => openSection(activeSection.section)}>Cancelar</button>
          </div>
          {messageView && copyStatus && <p role="status" className="text-sm font-medium text-bordeaux md:col-span-2">{copyStatus}</p>}
        </form>
      ) : !canWrite ? (
        <p className="mt-6 rounded-2xl border border-border-muted bg-surface-warm/60 px-4 py-3 text-sm text-ink-charcoal/70">
          Entre na sua conta para acessar seu CRM.
        </p>
      ) : null}

      {canWrite && !loadFailed && !selectedClient && <section className="mt-5 overflow-x-auto rounded-lg border border-border-muted bg-white">
        {loading ? (
          <p className="p-5 text-sm text-ink-charcoal/70">Carregando…</p>
        ) : activeSection.section === "social-posts" ? (
          <SocialPlanner items={items} disabled={saving || fileBusy || formOpen}
            onEdit={editItem} onDraft={(values) => handoff("social-posts", values)} />
        ) : promptView ? (
          <PromptLibrary items={items} disabled={saving || fileBusy || formOpen} onEdit={editItem} onDraft={(values) => handoff("prompts", values)} />
        ) : playbookView ? (
          <OfficePlaybook key={playbookFocus ?? "default"} items={items} disabled={saving || fileBusy || formOpen} initialStage={playbookFocus} onStageChange={setPlaybookFocus} onEdit={editItem} onDraft={(values) => handoff("playbook", values)} onNavigate={openSection} />
        ) : visibleItems.length === 0 ? (
          <p className="p-5 text-sm text-ink-charcoal/70">
            {clientView && (clientFilter !== "all" || clientQuery.trim()) ? "Nenhum cliente corresponde aos filtros." : leadView && (leadStage !== "all" || leadQueueFilter !== "all" || leadQuery.trim()) ? "Nenhum lead corresponde aos filtros." : processView && deadlineFilter !== "all" ? "Nenhum processo neste filtro de prazo." : "Nenhum registro nesta seção."}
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
              {visibleItems.map((item) => (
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
                      ) : clientView && field === "pendingDocuments" ? (
                        <span className="whitespace-pre-line [overflow-wrap:anywhere]">{item.pendingDocuments ? formatCell(field, item.pendingDocuments) : "Não detalhado"}</span>
                      ) : linkedView && field === "clientName" ? (
                        <div className="grid gap-1"><span>{formatCell(field, item[field])}</span><span className="text-xs text-ink-charcoal/75">{item.clientId ? "Vinculado" : "Sem vínculo"}</span></div>
                      ) : leadView && field === "name" ? (
                        <div className="grid gap-1">
                          <span className="font-semibold">{formatCell(field, item[field])}</span>
                          {Boolean(item.source) && <span className="text-xs text-ink-charcoal/75">Origem: {formatCell("source", item.source)}</span>}
                        </div>
                      ) : leadView && field === "nextContactAt" ? (
                        <div className="grid gap-1">
                          <span>{displayCrmDate(item.nextContactAt)}</span>
                          {today && <span className={["overdue", "today"].includes(leadQueue(item, today)) ? "text-xs font-semibold text-bordeaux" : "text-xs text-ink-charcoal/75"}>{leadQueueLabels[leadQueue(item, today)]}</span>}
                          {typeof item.nextAction === "string" && item.nextAction && <span className="[overflow-wrap:anywhere]">{item.nextAction}</span>}
                          {displayCrmDate(item.lastContactAt) !== "—" && <span className="text-xs text-ink-charcoal/75">Último: {displayCrmDate(item.lastContactAt)}</span>}
                        </div>
                      ) : processView && field === "responseDeadline" ? (
                        <div className="grid gap-1">
                          <span>{displayCrmDate(item[field])}</span>
                          {typeof item.deadlineSource === "string" && item.deadlineSource && <span className="text-xs">Fonte: {item.deadlineSource}</span>}
                          {typeof item.deadlineOwner === "string" && item.deadlineOwner && <span className="text-xs">Responsável: {item.deadlineOwner}</span>}
                          {today && item.status !== "concluido" && displayCrmDate(item[field]) !== "—" && (() => {
                            const group = processDeadline(item[field], item.status, today);
                            if (group === "overdue") return <span className="text-xs font-semibold text-bordeaux">Vencido</span>;
                            if (group === "today") return <span className="text-xs font-semibold text-bordeaux">Vence hoje</span>;
                            return null;
                          })()}
                        </div>
                      ) : formatCell(field, item[field])}
                      </div>
                    </td>
                  ))}
                  {canWrite && (
                    <td role="cell" className="block px-4 py-2 md:table-cell md:py-3">
                      <div className="grid gap-2 text-bordeaux">
                        <button type="button" disabled={saving || fileBusy} onClick={() => editItem(item)} className={rowActionClass}><PencilSimpleIcon aria-hidden="true" size={17} />Editar</button>
                        {messageView && <button type="button" disabled={saving || fileBusy} className={rowActionClass}
                          onClick={() => handoff("message-templates", { category: String(item.category ?? ""), title: String(item.title ?? ""), content: String(item.content ?? "") })}>
                          <ChatCircleDotsIcon aria-hidden="true" size={17} />Preparar rascunho
                        </button>}
                        {leadView && <button type="button" disabled={saving || fileBusy} className={rowActionClass} onClick={() => handoff("clients", { name: String(item.name), phone: String(item.phone ?? ""), practiceArea: String(item.practiceArea ?? ""), value: String(item.quotedValue ?? "") })}><ArrowRightIcon aria-hidden="true" size={17} />Preparar cadastro do cliente</button>}
                        {clientView && <>
                          <button type="button" disabled={saving || fileBusy} className={rowActionClass} onClick={() => { setSelectedClient(item); setFeedback(null); setError(null); setFormOpen(false); }}>Ver ficha</button>
                          <button type="button" className={rowActionClass} onClick={() => handoff("processes", { clientId: item.id, clientName: String(item.name) })}><ArrowRightIcon aria-hidden="true" size={17} />Preparar processo</button>
                          <button type="button" className={rowActionClass} onClick={() => handoff("documents", { clientId: item.id, clientName: String(item.name) })}><ArrowRightIcon aria-hidden="true" size={17} />Preparar documento</button>
                        </>}
                        {activeSection.section === "processes" && item.status === "concluido" && <button type="button" className={rowActionClass} onClick={() => { openSection("playbook"); setPlaybookFocus("pos_venda"); }}><ArrowRightIcon aria-hidden="true" size={17} />Consultar pós-venda no playbook</button>}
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
