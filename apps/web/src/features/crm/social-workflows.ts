import { brasiliaDay, displayCrmDate } from "./workflows";

export const socialNetworkLabels = { instagram_tiktok: "Instagram / TikTok", facebook: "Facebook" } as const;
export const socialFormatLabels = { post: "Post", reels: "Reels", reels_lofi: "Reels lo-fi", story: "Stories" } as const;
export const socialStatusLabels = { nao_iniciada: "Não iniciada", a_postar: "A postar", publicado: "Publicado" } as const;

export function socialMonth(now = new Date()) {
  return brasiliaDay(now).slice(0, 7);
}
export function shiftSocialMonth(month: string, delta: number) {
  const [year, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, m - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}
export function socialCalendarDays(month: string) {
  const [year, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, m - 1, 1));
  const count = new Date(Date.UTC(year, m, 0)).getUTCDate();
  // Monday first.
  const blanks = (first.getUTCDay() + 6) % 7;
  const days: (string | null)[] = Array.from({ length: blanks }, () => null);
  for (let day = 1; day <= count; day++) days.push(`${month}-${String(day).padStart(2, "0")}`);
  while (days.length % 7) days.push(null);
  return days;
}
export function socialMonthLabel(month: string) {
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`));
}
export type SocialRecord = Record<string, unknown>;
export function socialDate(value: unknown): string | null {
  return typeof value === "string" && displayCrmDate(value) !== "—" ? value : null;
}
export function socialIsOverdue(item: SocialRecord, today: string) {
  const day = socialDate(item.scheduledFor);
  return day !== null && day < today && item.status !== "publicado";
}
export function socialMatches(item: SocialRecord, query: string) {
  const normal = (value: unknown) => String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
  const text = normal(query.trim());
  return !text || [item.title, item.centralTheme, item.caption].some((value) => normal(value).includes(text));
}
export function socialAgenda<T extends SocialRecord>(items: T[], today: string) {
  return [...items].sort((a, b) => {
    const priority = (item: SocialRecord) => socialIsOverdue(item, today) ? 0 : item.status === "publicado" ? 3 : socialDate(item.scheduledFor) ? 1 : 2;
    return priority(a) - priority(b)
      || (socialDate(a.scheduledFor) ?? "").localeCompare(socialDate(b.scheduledFor) ?? "")
      || String(a.title ?? "").localeCompare(String(b.title ?? ""), "pt-BR");
  });
}
export function socialDayCounts(items: SocialRecord[]) {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const day = socialDate(item.scheduledFor);
    if (day) counts[day] = (counts[day] ?? 0) + 1;
  }
  return counts;
}

// Editable scaffolding only: no client facts, case results or promises.
export const socialDraftTemplates = [
  { label: "Post educativo", format: "post", title: "Pauta educativa", centralTheme: "",
    caption: "[Pergunta frequente sobre o tema]\n[Explicação objetiva e conferida]\n[Orientação geral e fonte, se aplicável]",
    notes: "1. Definir o tema.\n2. Conferir informações e fonte.\n3. Preparar arte e revisar legenda." },
  { label: "Roteiro de Reels", format: "reels", title: "Roteiro de vídeo curto", centralTheme: "",
    caption: "[Resumo breve sobre o tema]\n[Informação conferida]\n[Convite para conhecer o conteúdo]",
    notes: "Abertura: [pergunta ou situação]\nDesenvolvimento: [explicação em dois pontos]\nFechamento: [orientação geral]\nRevisar áudio, texto na tela e informações." },
  { label: "Stories em sequência", format: "story", title: "Sequência de stories", centralTheme: "",
    caption: "[Tema e contexto]\n[Informação conferida]",
    notes: "Story 1: [contexto]\nStory 2: [explicação]\nStory 3: [pergunta para interação ou orientação geral]" },
] as const;
