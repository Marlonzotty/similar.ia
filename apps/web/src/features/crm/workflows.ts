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
