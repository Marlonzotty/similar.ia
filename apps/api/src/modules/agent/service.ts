import type { FastifyBaseLogger } from "fastify";
import type { LegalTopicsResponse, Report, ReportActor } from "@similiaria/domain";
import { env } from "../../config/env";
import { incrementMetric } from "../../observability/metrics";
import { addAuditLog } from "../audit/store";
import { createLegalAnalysisResponse } from "../ai/provider";
import { getReportFile } from "../files/store";
import type { GenerateLegalTopicsInput } from "./schemas";
import { buildLegalAnalysisPrompt, LEGAL_ANALYSIS_SYSTEM_PROMPT } from "./prompt";

const DISCLAIMER = "Análise assistiva sujeita a revisão jurídica e técnica humana.";
const MAX_REQUESTS_PER_MINUTE = 5;
const REQUEST_WINDOW_MS = 60_000;
const requestHistory = new Map<string, number[]>();

type AgentSuccess = {
  status: "success";
  content: string;
  citations: LegalTopicsResponse["citations"];
  warnings: string[];
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    model: string;
  };
};

type AgentFailure = {
  code: "rate_limited" | "provider_failed";
  message: string;
};

function clipExcerpt(value: string, max = 180) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > max ? `${normalized.slice(0, max - 3)}...` : normalized;
}

function buildCitations(report: Report): LegalTopicsResponse["citations"] {
  return [
    { field: "technicalSummary", excerpt: clipExcerpt(report.technicalSummary) },
    { field: "conclusionText", excerpt: clipExcerpt(report.conclusionText) },
    { field: "workActivity", excerpt: clipExcerpt(report.workActivity, 120) }
  ];
}

function sanitizeObjective(objective: string) {
  return objective.replace(/[<>{}`]/g, "").trim();
}

function registerRequest(actor: ReportActor) {
  const now = Date.now();
  const current = (requestHistory.get(actor.id) ?? []).filter((timestamp) => now - timestamp < REQUEST_WINDOW_MS);

  if (current.length >= MAX_REQUESTS_PER_MINUTE) {
    return false;
  }

  current.push(now);
  requestHistory.set(actor.id, current);
  return true;
}

async function callProvider(report: Report, input: GenerateLegalTopicsInput): Promise<AgentSuccess> {
  const sanitizedObjective = sanitizeObjective(input.objective);

  if (env.AI_PROVIDER_FORCE_FAILURE || /\bSIMULATE_PROVIDER_FAILURE\b/i.test(input.objective)) {
    throw new Error("Provider failure simulated");
  }

  if (report.isSensitive || report.hasPersonalData || report.anonymizationStatus !== "sanitized") {
    throw new Error("Report is not eligible for external AI processing before sanitization");
  }

  const storedFile = getReportFile(report.id);
  const providerResponse = await createLegalAnalysisResponse({
    instructions: LEGAL_ANALYSIS_SYSTEM_PROMPT,
    prompt: buildLegalAnalysisPrompt(report, sanitizedObjective, Boolean(storedFile)),
    pdf: storedFile
  });

  return {
    status: "success",
    content: providerResponse.content,
    citations: buildCitations(report),
    warnings: [
      "Conferir cada fundamento normativo na fonte oficial vigente para o período analisado.",
      storedFile
        ? "O PDF foi processado pelo provedor de IA configurado."
        : "O PDF real não estava armazenado; a análise utilizou somente os metadados cadastrados."
    ],
    usage: providerResponse.usage
  };
}

function buildFallback(report: Report, input: GenerateLegalTopicsInput): LegalTopicsResponse {
  const content = [
    `Objetivo de redacao: ${sanitizeObjective(input.objective)}.`,
    `1. Sintese do laudo\n- Documento: ${report.title}\n- Tipo de tese: ${report.thesisType}\n- Fonte: ${report.sourceName}.`,
    `2. Pontos tecnicos a explorar\n- Atividade real: ${clipExcerpt(report.workActivity, 180)}\n- Resumo tecnico: ${clipExcerpt(report.technicalSummary, 200)}.`,
    `3. Estrutura inicial de argumentacao\n- Identificar exposicao ocupacional relevante.\n- Relacionar conclusao tecnica com pedidos e provas complementares.\n- Reservar validacao juridica final antes do protocolo.`
  ].join("\n\n");

  return {
    status: "fallback",
    content,
    disclaimer: DISCLAIMER,
    citations: buildCitations(report),
    warnings: [
      "Fallback backend acionado: revisar profundidade argumentativa.",
      "Nao tratar o texto como conclusao juridica definitiva."
    ]
  };
}

async function logGeneration(
  logger: FastifyBaseLogger,
  actor: ReportActor,
  report: Report,
  response: LegalTopicsResponse,
  meta: {
    latencyMs: number;
    inputTokens: number | null;
    outputTokens: number | null;
    model: string;
    fallbackReason: string | null;
  }
) {
  incrementMetric("legal_topics.generated");
  logger.info(
    {
      event: "legal_topics.generated",
      actorUserId: actor.id,
      reportId: report.id,
      status: response.status,
      latencyMs: meta.latencyMs,
      inputTokens: meta.inputTokens,
      outputTokens: meta.outputTokens,
      model: meta.model,
      fallbackReason: meta.fallbackReason
    },
    "Legal topics generated"
  );

  await addAuditLog({
    actorUserId: actor.id,
    entityType: "report",
    entityId: report.id,
    action: "legal_topics.generated",
    payload: {
      status: response.status,
      latencyMs: meta.latencyMs,
      inputTokens: meta.inputTokens,
      outputTokens: meta.outputTokens,
      model: meta.model,
      fallbackReason: meta.fallbackReason
    }
  }).catch(() => logger.warn("Generation audit unavailable"));

  if (response.status === "fallback") {
    incrementMetric("agent.fallback.used");
    logger.warn(
      {
        event: "agent.fallback.used",
        actorUserId: actor.id,
        reportId: report.id,
        fallbackReason: meta.fallbackReason
      },
      "Agent fallback used"
    );

    await addAuditLog({
      actorUserId: actor.id,
      entityType: "report",
      entityId: report.id,
      action: "agent.fallback.used",
      payload: {
        fallbackReason: meta.fallbackReason
      }
    }).catch(() => logger.warn("Generation fallback audit unavailable"));
  }
}

export function validateLegalTopicsRateLimit(actor: ReportActor): AgentFailure | null {
  if (registerRequest(actor)) {
    return null;
  }

  return {
    code: "rate_limited",
    message: "Rate limit exceeded for legal topic generation."
  };
}

export async function generateLegalTopicsService(
  report: Report,
  input: GenerateLegalTopicsInput,
  actor: ReportActor,
  logger: FastifyBaseLogger
): Promise<LegalTopicsResponse> {
  const startedAt = Date.now();

  try {
    const providerResult = await callProvider(report, input);
    const response: LegalTopicsResponse = {
      status: providerResult.status,
      content: providerResult.content,
      disclaimer: DISCLAIMER,
      citations: providerResult.citations,
      warnings: providerResult.warnings
    };

    await logGeneration(logger, actor, report, response, {
      latencyMs: Date.now() - startedAt,
      inputTokens: providerResult.usage.inputTokens,
      outputTokens: providerResult.usage.outputTokens,
      model: providerResult.usage.model,
      fallbackReason: null
    });

    return response;
  } catch {
    const response = buildFallback(report, input);
    const fallbackReason = "provider_or_local_fallback";

    await logGeneration(logger, actor, report, response, {
      latencyMs: Date.now() - startedAt,
      inputTokens: null,
      outputTokens: null,
      model: env.AI_PROVIDER_MODEL,
      fallbackReason
    });

    return response;
  }
}

export function resetLegalTopicsRateLimitStore() {
  requestHistory.clear();
}
