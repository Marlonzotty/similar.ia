import { createHash } from "node:crypto";
import type { CatalogPreview } from "@similiaria/domain";

export type PreviewPage = { pageNumber: number | null; text: string };
type Field = "cboCode" | "cnaeCode" | "stateCode" | "documentYear" | "jobTitle" | "thesisType";
type Candidate = { value: string; page: number | null };
const UNKNOWN = "Não informado";
const STATES = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const REGIONS: Record<string, string> = Object.fromEntries(
  Object.entries({
    norte: "AC AP AM PA RO RR TO", nordeste: "AL BA CE MA PB PE PI RN SE",
    "centro-oeste": "DF GO MT MS", sudeste: "ES MG RJ SP", sul: "PR RS SC"
  }).flatMap(([region, states]) => states.split(" ").map((state) => [state, region]))
);

// Deliberately closed vocabularies: no arbitrary OCR snippets or generated text reach the free catalogue.
const JOBS = [
  "Auxiliar de produção", "Operador de produção", "Operador de máquinas", "Operador de forno",
  "Ajudante de produção", "Auxiliar de acabamento", "Auxiliar de limpeza", "Auxiliar administrativo",
  "Mecânico industrial", "Mecânico de manutenção", "Eletricista de manutenção", "Eletricista",
  "Soldador", "Motorista de caminhão", "Motorista", "Operador de empilhadeira", "Pedreiro",
  "Pintor automotivo", "Pintor", "Torneiro mecânico", "Ajudante de impressor", "Impressor",
  "Vigilante", "Porteiro", "Enfermeiro", "Técnico de enfermagem", "Servente de obras",
  "Trabalhador rural", "Frentista", "Operador de caldeira", "Minerador"
] as const;
const THEMES = [
  { id: "noise", label: "Ruído", pattern: /\bru[ií]do(?:s)?\b/giu },
  { id: "heat", label: "Calor", pattern: /\bcalor\b/giu },
  { id: "fumes", label: "Fumos metálicos", pattern: /\bfumos\s+met[aá]licos\b/giu },
  { id: "chemicals", label: "Agentes químicos", pattern: /\b(?:agentes?\s+qu[ií]micos?|solventes?|hidrocarbonetos?)\b/giu },
  { id: "biological", label: "Agentes biológicos", pattern: /\bagentes?\s+biol[oó]gicos?\b/giu },
  { id: "vibration", label: "Vibração", pattern: /\bvibra[çc][aã]o\b/giu },
  { id: "cold", label: "Frio", pattern: /\bfrio\b/giu },
  { id: "dust", label: "Poeiras", pattern: /\bpoeiras?\b/giu },
  { id: "electricity", label: "Eletricidade", pattern: /\beletricidade\b/giu },
  { id: "ergonomics", label: "Ergonomia", pattern: /\bergonomia\b/giu },
  { id: "insalubridade", label: "Insalubridade", pattern: /\binsalubridade\b/giu },
  { id: "periculosidade", label: "Periculosidade", pattern: /\bpericulosidade\b/giu },
  { id: "aposentadoria_especial", label: "Aposentadoria especial", pattern: /\baposentadoria\s+especial\b/giu }
] as const;

function normalized(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function splitOcrPages(text: string): PreviewPage[] {
  const markers = Array.from(text.matchAll(/^--- P[áa]gina (\d+) ---\r?$/gmu));
  if (!markers.length) return [{ pageNumber: null, text }];
  const result: PreviewPage[] = [];
  if (markers[0]!.index! > 0) result.push({ pageNumber: null, text: text.slice(0, markers[0]!.index) });
  markers.forEach((marker, index) => {
    const start = marker.index! + marker[0].length;
    result.push({ pageNumber: Number(marker[1]), text: text.slice(start, markers[index + 1]?.index ?? text.length) });
  });
  return result;
}

function normalizeCode(value: string, kind: "cbo" | "cnae") {
  const digits = value.replace(/\D/gu, "");
  if (kind === "cbo" && digits.length === 6 && !/^0+$/u.test(digits)) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  if (kind === "cnae" && digits.length === 7 && !/^0+$/u.test(digits)) return `${digits.slice(0, 2)}.${digits.slice(2, 4)}-${digits[4]}/${digits.slice(5)}`;
  return null;
}

export function extractCatalogPreview(extractedText: string): CatalogPreview {
  const candidates: Record<Field, Candidate[]> = {
    cboCode: [], cnaeCode: [], stateCode: [], documentYear: [], jobTitle: [], thesisType: []
  };
  const themes = new Map<string, { id: string; label: string; page: number | null }>();
  const add = (field: Field, value: string | null, page: number | null) => {
    if (value && !candidates[field].some((current) => current.value === value)) candidates[field].push({ value, page });
  };
  for (const { pageNumber, text } of splitOcrPages(extractedText)) {
    const source = normalized(text);
    // Only explicitly labelled, complete codes; no guessing from an occupation, CPF, CNPJ or file name.
    for (const match of source.matchAll(/\b(?:cbo|classificacao brasileira de ocupacoes)\s*(?:n[ºo°.]?\s*)?[:=]?\s*(\d{4}[ \t.-]?\d{2})(?![\d./-])/gu)) {
      add("cboCode", normalizeCode(match[1]!, "cbo"), pageNumber);
    }
    for (const match of source.matchAll(/\b(?:cnae|classificacao nacional de atividades economicas)\s*(?:n[ºo°.]?\s*)?[:=]?\s*(\d{2}[. \t]?\d{2}[- \t]?\d[/\- \t]?\d{2})(?![\d./-])/gu)) {
      add("cnaeCode", normalizeCode(match[1]!, "cnae"), pageNumber);
    }
    for (const match of source.matchAll(/\b(?:uf|estado)\s*[:=]\s*([a-z]{2})\b/gu)) {
      const state = match[1]!.toUpperCase();
      add("stateCode", STATES.includes(state) ? state : null, pageNumber);
    }
    for (const match of source.matchAll(/\b(?:ano do (?:laudo|documento|relatorio)|data (?:de emissao|do laudo|do documento))\s*[:=]\s*(?:\d{1,2}[./-]\d{1,2}[./-])?((?:19|20)\d{2})\b/gu)) {
      const year = Number(match[1]);
      if (year <= new Date().getUTCFullYear()) add("documentYear", String(year), pageNumber);
    }
    for (const match of source.matchAll(/\b(?:cargo|funcao|ocupacao)\s*[:=]\s*([^\r\n;|]{1,120})/gu)) {
      const occupation = match[1]!.trim();
      // Exact vocabulary match, never copy a free-text name or other private information.
      const job = JOBS.find((entry) => normalized(entry) === occupation);
      add("jobTitle", job ?? null, pageNumber);
    }
    for (const match of source.matchAll(/\b(?:tese|objeto da pericia|objeto do laudo)\s*[:=]\s*([^\r\n;|]{1,120})/gu)) {
      const value = match[1]!.trim();
      const thesis = [
        ["insalubridade", "adicional_insalubridade"], ["adicional de insalubridade", "adicional_insalubridade"],
        ["periculosidade", "periculosidade"], ["aposentadoria especial", "aposentadoria_especial"],
        ["ergonomia", "nr17_ergonomia"], ["nr-17", "nr17_ergonomia"]
      ].find(([label]) => label === value)?.[1];
      add("thesisType", thesis ?? null, pageNumber);
    }
    for (const theme of THEMES) {
      if (!themes.has(theme.id) && text.search(theme.pattern) >= 0) {
        themes.set(theme.id, { id: theme.id, label: theme.label, page: pageNumber });
      }
    }
  }
  const conflicts = (Object.keys(candidates) as Field[]).filter((field) => candidates[field].length > 1);
  const evidence = Object.fromEntries((Object.keys(candidates) as Field[]).flatMap((field) =>
    candidates[field].length === 1 ? [[field, candidates[field][0]!.page]] : []
  ));
  const value = (field: Field) => candidates[field].length === 1 ? candidates[field][0]!.value : UNKNOWN;
  const stateCode = value("stateCode");
  const jobTitle = value("jobTitle");
  const documentYear = Number(value("documentYear")) || 0;
  return {
    version: 1,
    sourceHash: createHash("sha256").update(extractedText).digest("hex"),
    cboCode: value("cboCode"), cnaeCode: value("cnaeCode"), stateCode, documentYear,
    regionCode: REGIONS[stateCode] ?? UNKNOWN, jobTitle, thesisType: value("thesisType"),
    themes: [...themes.values()], evidence, conflicts, aiTheme: null, aiReviewed: false
  };
}

export function mergeStoredAiPreview(preview: CatalogPreview, storedMetadata: unknown): CatalogPreview {
  const stored = (storedMetadata as { catalogPreview?: Partial<CatalogPreview> } | null)?.catalogPreview;
  if (stored?.version !== preview.version || stored.sourceHash !== preview.sourceHash || stored.aiReviewed !== true) return preview;
  return {
    ...preview,
    aiReviewed: true,
    aiTheme: preview.themes.some((theme) => theme.id === stored.aiTheme) ? stored.aiTheme! : null
  };
}

export function getPreviewTitle(preview: CatalogPreview) {
  if (preview.jobTitle !== UNKNOWN) return `Laudo — ${preview.jobTitle}`;
  const principal = preview.themes.find((theme) => theme.id === preview.aiTheme);
  if (principal) return `Laudo — menção a ${principal.label.toLowerCase()}`;
  if (preview.themes.length) return "Laudo — temas ocupacionais";
  if (preview.cboCode !== UNKNOWN) return `Laudo — CBO ${preview.cboCode}`;
  if (preview.cnaeCode !== UNKNOWN) return `Laudo — CNAE ${preview.cnaeCode}`;
  return "Laudo importado";
}
