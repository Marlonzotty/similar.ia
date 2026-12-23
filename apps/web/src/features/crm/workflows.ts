export const deadlineLabels = {
  overdue: "Vencidos",
  today: "Vencem hoje",
  week: "Próximos 7 dias",
  fortnight: "De 8 a 14 dias",
  later: "Após 14 dias",
  unscheduled: "Sem prazo",
  closed: "Concluídos"
} as const;

export type DeadlineGroup = keyof typeof deadlineLabels;

const dateInBrasilia = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"
});

export function brasiliaDay(now = new Date()) {
  const parts = Object.fromEntries(dateInBrasilia.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const dayMs = 86_400_000;

function parseDay(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms : null;
}

export function processDeadline(deadline: unknown, status: unknown, today: string): DeadlineGroup {
  if (status === "concluido") return "closed";
  const date = parseDay(deadline);
  const start = parseDay(today);
  if (date === null || start === null) return "unscheduled";
  const days = (date - start) / dayMs;
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= 7) return "week";
  if (days <= 14) return "fortnight";
  return "later";
}

export function displayCrmDate(value: unknown) {
  if (parseDay(value) === null) return "—";
  return (value as string).split("-").reverse().join("/");
}

export const messageDrafts = [
  {
    category: "primeiro_contato",
    title: "Confirmar atendimento",
    content: "Olá, [nome]. Seu atendimento está marcado para [data], às [horário], por [canal ou endereço]. Você consegue confirmar a presença? Se precisar remarcar, pode avisar por aqui."
  },
  {
    category: "follow_up",
    title: "Solicitar documentos",
    content: "Olá, [nome]. Para dar continuidade ao seu atendimento, precisamos de [lista de documentos]. Por favor, envie os arquivos por [canal seguro do escritório]. Se tiver dificuldade para encontrar algum documento, me avise."
  },
  {
    category: "pos_reuniao",
    title: "Atualizar andamento",
    content: "Olá, [nome]. Passo para atualizar você: [andamento confirmado]. O próximo passo é [próxima etapa]. Se houver alguma providência da sua parte, informaremos o que você precisa fazer."
  }
] as const;

export function hasDraftPlaceholders(text: string) {
  return /\[[^\]\r\n]+\]/u.test(text);
}

// The pipeline preserves its four existing stages. Scheduling is explicit;
// no inferred prospect score, automatic communication or automatic conversion.
export const leadStageLabels = {
  follow_up_1: "Follow-up 1",
  follow_up_2: "Follow-up 2",
  follow_up_3: "Follow-up 3",
  concluido: "Concluído"
} as const;
export type LeadStage = keyof typeof leadStageLabels;
export const leadQueueLabels = {
  overdue: "Retorno atrasado",
  today: "Retorno hoje",
  unscheduled: "Sem retorno agendado",
  upcoming: "Retorno futuro",
  closed: "Concluído"
} as const;
export type LeadQueue = keyof typeof leadQueueLabels;
type LeadData = Record<string, unknown>;

export function leadQueue(lead: LeadData, today: string): LeadQueue {
  if (lead.followUpStage === "concluido") return "closed";
  const next = parseDay(lead.nextContactAt);
  const start = parseDay(today);
  if (next === null || start === null) return "unscheduled";
  if (next < start) return "overdue";
  if (next === start) return "today";
  return "upcoming";
}

function searchable(value: unknown) {
  return String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
}

export function leadMatches(lead: LeadData, query: string) {
  const normalized = searchable(query.trim());
  if (!normalized) return true;
  const fields = [lead.name, lead.phone, lead.practiceArea, lead.source, lead.nextAction];
  if (fields.some((field) => searchable(field).includes(normalized))) return true;
  return /^[+\d()\s.-]+$/.test(normalized)
    && normalized.replace(/\D/g, "").length > 0
    && String(lead.phone ?? "").replace(/\D/g, "").includes(normalized.replace(/\D/g, ""));
}

export function leadDashboard<T extends LeadData>(leads: T[], today: string) {
  const queue = Object.keys(leadQueueLabels) as LeadQueue[];
  const stages = Object.keys(leadStageLabels) as LeadStage[];
  const counts = Object.fromEntries(queue.map((key) => [key, 0])) as Record<LeadQueue, number>;
  const stageCounts = Object.fromEntries(stages.map((key) => [key, 0])) as Record<LeadStage, number>;
  const rows = leads.map((item) => ({ item, group: leadQueue(item, today) }));
  for (const { item, group } of rows) {
    counts[group]++;
    if (stages.includes(item.followUpStage as LeadStage)) stageCounts[item.followUpStage as LeadStage]++;
  }
  rows.sort((a, b) => queue.indexOf(a.group) - queue.indexOf(b.group)
    || String(a.item.nextContactAt ?? "").localeCompare(String(b.item.nextContactAt ?? ""))
    || String(a.item.lastContactAt ?? "").localeCompare(String(b.item.lastContactAt ?? ""))
    || String(a.item.name ?? "").localeCompare(String(b.item.name ?? ""), "pt-BR"));
  return { rows, counts, stageCounts };
}

// A text note is an explicit outstanding item even if the manual status was
// changed. A blank note does not prove that documentation is complete.
export function clientHasPendingDocuments(client: Record<string, unknown>) {
  return ["aguardando_documentacao", "cobrar_documentacao"].includes(String(client.status))
    || Boolean(String(client.pendingDocuments ?? "").trim());
}
