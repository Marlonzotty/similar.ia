import type { Report, RoleCode, SearchFilters, SearchResultItem } from "@similiaria/domain";
import { env } from "../../config/env";
import { createEmbeddings, isAiProviderConfigured } from "../ai/provider";
import { listReports } from "../reports/store";
import { clientVisibleReport } from "../reports/public-projection";

const harmfulAgentLabels: Record<string, string> = {
  noise: "Ruido",
  heat: "Calor",
  fumes: "Fumos metalicos"
};

type SearchInput = {
  query?: string;
  filters?: Partial<SearchFilters>;
  page?: number;
  pageSize?: number;
};

type SearchActor = {
  role: RoleCode;
};

type SearchFiltersResponse = {
  cboCodes: string[];
  cnaeCodes: string[];
  stateCodes: string[];
  years: number[];
  documentTypes: string[];
  thesisTypes: string[];
  harmfulAgents: Array<{ id: string; label: string }>;
};

type SearchExplanation = {
  score: number;
  matchedFields: string[];
  summary: string;
};

const embeddingCache = new Map<
  string,
  {
    updatedAt: string;
    model: string;
    vector: number[];
  }
>();

function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

async function getVisibleReports(role: RoleCode) {
  const reports = await listReports();
  return role === "client" ? reports.filter((report) => report.status === "published").map(clientVisibleReport) : reports;
}

function matchesArrayFilter<T>(selected: T[] | undefined, current: T) {
  return !selected?.length || selected.includes(current);
}

function matchesReportFilters(report: Report, filters: Partial<SearchFilters>) {
  const years = filters.years;

  return (
    matchesArrayFilter(filters.cnaeCodes, report.cnaeCode) &&
    matchesArrayFilter(filters.cboCodes, report.cboCode) &&
    matchesArrayFilter(filters.stateCodes, report.stateCode) &&
    (!years?.length || years.includes(report.documentYear)) &&
    matchesArrayFilter(filters.documentTypes, report.documentType) &&
    matchesArrayFilter(filters.thesisTypes, report.thesisType) &&
    (!filters.harmfulAgentIds?.length ||
      filters.harmfulAgentIds.some((agentId) => report.harmfulAgentIds.includes(agentId)))
  );
}

function scoreReportLexically(report: Report, query: string): SearchExplanation | null {
  const normalizedQuery = normalizeText(query.trim());

  if (!normalizedQuery) {
    return {
      score: 0.5,
      matchedFields: ["metadata"],
      summary: "Resultado compativel com os filtros estruturados aplicados."
    };
  }

  const fields = [
    { key: "title", value: report.title, weight: 3 },
    { key: "cboCode", value: report.cboCode, weight: 2 },
    { key: "cnaeCode", value: report.cnaeCode, weight: 2 },
    { key: "catalogThemes", value: report.catalogPreview?.themes.map((theme) => theme.label).join(" ") ?? "", weight: 1 },
    { key: "technicalSummary", value: report.technicalSummary, weight: 3 },
    { key: "conclusionText", value: report.conclusionText, weight: 2 },
    { key: "workActivity", value: report.workActivity, weight: 2 },
    { key: "harmfulAgents", value: report.harmfulAgentIds.map((id) => harmfulAgentLabels[id] ?? id).join(" "), weight: 2 },
    { key: "jobTitle", value: report.jobTitle, weight: 1 },
    { key: "thesisType", value: report.thesisType, weight: 1 }
  ];

  let score = 0;
  const matchedFields: string[] = [];

  for (const field of fields) {
    const normalizedField = normalizeText(field.value);

    if (normalizedField.includes(normalizedQuery)) {
      score += field.weight;
      matchedFields.push(field.key);
      continue;
    }

    const queryTokens = normalizedQuery.split(/\s+/).filter(Boolean);
    const tokenMatches = queryTokens.filter((token) => normalizedField.includes(token)).length;

    if (tokenMatches > 0) {
      score += (field.weight * tokenMatches) / Math.max(queryTokens.length, 1);
      matchedFields.push(field.key);
    }
  }

  if (matchedFields.length === 0) {
    return null;
  }

  const summaryParts = matchedFields.slice(0, 2).map((field) => {
    if (field === "harmfulAgents") {
      return "agente nocivo";
    }

    if (field === "technicalSummary") {
      return "resumo tecnico";
    }

    if (field === "workActivity") {
      return "atividade descrita";
    }

    if (field === "conclusionText") {
      return "conclusao tecnica";
    }

    if (field === "title") {
      return "titulo";
    }

    return field;
  });

  return {
    score: Math.min(Number((score / 8).toFixed(2)), 0.99),
    matchedFields,
    summary: `Coincidencia em ${summaryParts.join(" e ")}.`
  };
}

function buildReportSearchText(report: Report) {
  if (report.catalogPreview) {
    return [report.title, report.jobTitle, report.cboCode, report.cnaeCode, report.stateCode, report.thesisType, ...report.catalogPreview.themes.map((theme) => theme.label)].filter((text) => text !== "Não informado").join("\n");
  }
  return [
    report.title,
    report.jobTitle,
    `CBO ${report.cboCode}`,
    `CNAE ${report.cnaeCode}`,
    report.workActivity,
    report.technicalSummary,
    report.conclusionText,
    report.thesisType,
    report.documentType,
    report.harmfulAgentIds.map((id) => harmfulAgentLabels[id] ?? id).join(" ")
  ]
    .filter(Boolean)
    .join("\n");
}

function cosineSimilarity(left: number[], right: number[]) {
  if (left.length === 0 || left.length !== right.length) {
    return 0;
  }

  let dotProduct = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let index = 0; index < left.length; index += 1) {
    const leftValue = left[index] ?? 0;
    const rightValue = right[index] ?? 0;
    dotProduct += leftValue * rightValue;
    leftMagnitude += leftValue * leftValue;
    rightMagnitude += rightValue * rightValue;
  }

  const denominator = Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude);
  return denominator === 0 ? 0 : dotProduct / denominator;
}

function canUseReportForSemanticSearch(report: Report) {
  // Imported records can only be embedded using the coarse, allowlisted catalogue projection.
  return Boolean(report.catalogPreview) || (!report.isSensitive && !report.hasPersonalData && report.anonymizationStatus === "sanitized");
}

async function scoreReportsSemantically(reports: Report[], query: string) {
  const eligibleReports = reports.filter(canUseReportForSemanticSearch);
  const missingReports = eligibleReports.filter((report) => {
    const cached = embeddingCache.get(report.id);
    return !cached || cached.updatedAt !== report.updatedAt || cached.model !== env.AI_PROVIDER_EMBEDDING_MODEL;
  });
  const embeddings = await createEmbeddings([
    query,
    ...missingReports.map(buildReportSearchText)
  ]);
  const queryVector = embeddings[0] ?? [];

  missingReports.forEach((report, index) => {
    embeddingCache.set(report.id, {
      updatedAt: report.updatedAt,
      model: env.AI_PROVIDER_EMBEDDING_MODEL,
      vector: embeddings[index + 1] ?? []
    });
  });

  return new Map(
    eligibleReports.map((report) => {
      const semanticScore = Math.max(0, Math.min(cosineSimilarity(queryVector, embeddingCache.get(report.id)?.vector ?? []), 0.99));
      const lexical = scoreReportLexically(report, query);
      const score = lexical
        ? Math.min(Number((semanticScore * 0.75 + lexical.score * 0.25).toFixed(2)), 0.99)
        : Number(semanticScore.toFixed(2));

      return [
        report.id,
        {
          score,
          matchedFields: ["semanticSimilarity", ...(lexical?.matchedFields ?? [])],
          summary: lexical
            ? `Similaridade semântica combinada com ${lexical.summary.toLowerCase()}`
            : "Similaridade semântica encontrada no conteúdo técnico e ocupacional."
        } satisfies SearchExplanation
      ] as const;
    })
  );
}

function buildSearchResultItem(report: Report, explanation: SearchExplanation): SearchResultItem {
  return {
    reportId: report.id,
    title: report.title,
    creditCost: report.creditCost ?? 1,
    score: explanation.score,
    explanation: {
      matchedFields: explanation.matchedFields,
      summary: explanation.summary
    },
    metadata: {
      stateCode: report.stateCode,
      documentYear: report.documentYear,
      thesisType: report.thesisType,
      documentType: report.documentType,
      cboCode: report.cboCode,
      cnaeCode: report.cnaeCode,
      harmfulAgentIds: report.harmfulAgentIds,
      ...(report.catalogPreview ? { preview: {
        jobTitle: report.catalogPreview.jobTitle,
        themes: report.catalogPreview.themes,
        evidence: report.catalogPreview.evidence,
        conflicts: report.catalogPreview.conflicts,
        aiReviewed: report.catalogPreview.aiReviewed
      }} : {})
    }
  };
}

export async function searchReportsService(input: SearchInput, actor: SearchActor) {
  const page = Math.max(input.page ?? 1, 1);
  const pageSize = Math.min(Math.max(input.pageSize ?? 10, 1), 50);
  const filters = input.filters ?? {};
  const query = input.query ?? "";

  const visibleReports = (await getVisibleReports(actor.role)).filter((report) => matchesReportFilters(report, filters));
  let semanticScores = new Map<string, SearchExplanation>();
  let strategy: "filters" | "lexical" | "semantic" = query.trim() ? "lexical" : "filters";

  if (query.trim() && isAiProviderConfigured()) {
    try {
      semanticScores = await scoreReportsSemantically(visibleReports, query.trim());
      strategy = semanticScores.size > 0 ? "semantic" : "lexical";
    } catch {
      semanticScores.clear();
      strategy = "lexical";
    }
  }

  const scoredItems = visibleReports
    .map((report) => {
      const explanation = semanticScores.get(report.id) ?? scoreReportLexically(report, query);

      if (!explanation) {
        return null;
      }

      return buildSearchResultItem(report, explanation);
    })
    .filter((item): item is SearchResultItem => item !== null)
    .sort((left, right) => right.score - left.score || right.metadata.documentYear - left.metadata.documentYear);

  const total = scoredItems.length;
  const start = (page - 1) * pageSize;
  const items = scoredItems.slice(start, start + pageSize);

  return {
    items,
    pagination: {
      page,
      pageSize,
      total
    },
    strategy
  };
}

export async function getSearchFiltersService(actor: SearchActor): Promise<SearchFiltersResponse> {
  const visibleReports = await getVisibleReports(actor.role);

  return {
    cboCodes: Array.from(new Set(visibleReports.map((report) => report.cboCode))).sort(),
    cnaeCodes: Array.from(new Set(visibleReports.map((report) => report.cnaeCode))).sort(),
    stateCodes: Array.from(new Set(visibleReports.map((report) => report.stateCode))).sort(),
    years: Array.from(new Set(visibleReports.map((report) => report.documentYear).filter((year) => year > 0))).sort((a, b) => b - a),
    documentTypes: Array.from(new Set(visibleReports.map((report) => report.documentType))).sort(),
    thesisTypes: Array.from(new Set(visibleReports.map((report) => report.thesisType))).sort(),
    harmfulAgents: Array.from(
      new Set(visibleReports.flatMap((report) => report.harmfulAgentIds))
    )
      .sort()
      .map((id) => ({
        id,
        label: harmfulAgentLabels[id] ?? id
      }))
  };
}

export function resetSearchEmbeddingCache() {
  embeddingCache.clear();
}
