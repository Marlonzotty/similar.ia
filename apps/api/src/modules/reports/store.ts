import type { Report } from "@similiaria/domain";
import { queryDatabase } from "../../db/client";
import { extractCatalogPreview, getPreviewTitle, mergeStoredAiPreview } from "../ingestion/catalog-preview";
import { env } from "../../config/env";
import { appendMemoryAudit, createAuditEvent, type AuditInput } from "../audit/store";
import { findEditorialReport, listEditorialReports, writeEditorialChange } from "./editorial-repository";

const now = () => new Date().toISOString();

function buildSeedReports() {
  return [
    [
      "seed-report-1",
      {
      id: "seed-report-1",
      title: "Laudo de ruido ocupacional em frigorifico",
      jobTitle: "Auxiliar de producao",
      cboCode: "8485-05",
      cnaeCode: "10.11-2-01",
      stateCode: "RS",
      regionCode: "sul",
      workActivity: "Atuacao em linha de processamento de carnes com exposicao a ruido intermitente.",
      documentYear: 2023,
      documentType: "laudo",
      thesisType: "insalubridade",
      sourceName: "Base interna",
      technicalSummary: "Ambiente fabril com exposicao ocupacional acima do limite de conforto acustico.",
      conclusionText: "Ha indicios tecnicos de insalubridade por ruido ocupacional.",
      harmfulAgentIds: ["noise"],
      status: "published",
      isSensitive: false,
      hasPersonalData: false,
      anonymizationStatus: "sanitized",
      createdBy: "seed-admin",
      reviewedBy: "seed-reviewer",
      publishedAt: now(),
      archivedAt: null,
      reviewNote: "Publicado como exemplo inicial.",
      qualityScore: 9.2,
      qualityNotes: "Documento revisado e apto para uso.",
      file: {
        uploaded: true,
        malwareScanStatus: "clean",
        id: "seed-file-1",
        originalFilename: "laudo-ruido.pdf",
        mimeType: "application/pdf",
        sizeBytes: 2480000
      },
      createdAt: now(),
      updatedAt: now()
      }
    ],
    [
      "seed-report-2",
      {
      id: "seed-report-2",
      title: "Pericia tecnica em metalurgia",
      jobTitle: "Operador de forno",
      cboCode: "7842-05",
      cnaeCode: "24.43-1-00",
      stateCode: "SP",
      regionCode: "sudeste",
      workActivity: "Operacao de forno industrial com calor e fumos metalicos.",
      documentYear: 2024,
      documentType: "laudo",
      thesisType: "insalubridade",
      sourceName: "Base interna",
      technicalSummary: "Documento aguardando revisao editorial.",
      conclusionText: "Parecer inicial em consolidacao.",
      harmfulAgentIds: ["heat", "fumes"],
      status: "pending_review",
      isSensitive: false,
      hasPersonalData: false,
      anonymizationStatus: "sanitized",
      createdBy: "seed-admin",
      reviewedBy: null,
      publishedAt: null,
      archivedAt: null,
      reviewNote: null,
      qualityScore: null,
      qualityNotes: null,
      file: {
        uploaded: true,
        malwareScanStatus: "clean",
        id: "seed-file-2",
        originalFilename: "pericia-metalurgia.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1940000
      },
      createdAt: now(),
      updatedAt: now()
      }
    ]
  ] satisfies Array<[string, Report]>;
}

const reports = new Map<string, Report>(buildSeedReports());

export async function hydrateImportedReports(documentId?: string) {
  const result = await queryDatabase<{
    id: string;
    original_filename: string;
    size_bytes: number;
    extracted_text: string | null;
    metadata_json: unknown;
    approval_status: string;
    commercial_report_id: string;
    commercial_status: string;
    commercial_credit_cost: number | null;
    created_at: string;
    updated_at: string;
  }>(`SELECT id, commercial_report_id, commercial_status, commercial_credit_cost, original_filename, size_bytes, extracted_text, metadata_json, approval_status, created_at::TEXT, updated_at::TEXT
      FROM raw_laud_documents
      WHERE approval_status = 'approved'
        AND commercial_report_id IS NOT NULL
        AND commercial_status = 'published'
        AND extraction_status = 'done' AND ($1::uuid IS NULL OR id = $1::uuid)`, [documentId ?? null]);

  for (const row of result.rows) {
    const preview = mergeStoredAiPreview(extractCatalogPreview(row.extracted_text ?? ""), row.metadata_json);
    const excerpt = row.extracted_text?.replace(/\s+/gu, " ").trim() ?? "Laudo importado da base documental.";
    const nowValue = row.updated_at ?? row.created_at;
    reports.set(row.commercial_report_id, {
      id: row.commercial_report_id,
      title: getPreviewTitle(preview),
      catalogPreview: preview,
      jobTitle: preview.jobTitle,
      cboCode: preview.cboCode,
      cnaeCode: preview.cnaeCode,
      stateCode: preview.stateCode,
      regionCode: preview.regionCode,
      workActivity: excerpt.slice(0, 1000),
      documentYear: preview.documentYear,
      documentType: "laudo",
      thesisType: preview.thesisType,
      sourceName: "Acervo importado",
      technicalSummary: excerpt.slice(0, 2000),
      conclusionText: excerpt.slice(-2000),
      harmfulAgentIds: [],
      status: "published",
      isSensitive: false,
      hasPersonalData: false,
      anonymizationStatus: "pending",
      createdBy: "importer",
      reviewedBy: "legacy-migration",
      publishedAt: nowValue,
      archivedAt: null,
      reviewNote: "PDF importado e vinculado; cadastro editorial e publicação ainda pendentes.",
      qualityScore: null,
      qualityNotes: null,
      creditCost: row.commercial_credit_cost ?? 1,
      file: {
        uploaded: true,
        malwareScanStatus: "clean",
        id: row.id,
        originalFilename: row.original_filename,
        mimeType: "application/pdf",
        sizeBytes: row.size_bytes
      },
      createdAt: row.created_at,
      updatedAt: nowValue
    });
  }
}

export async function listReports() {
  if (env.EDITORIAL_STORE !== "database") return Array.from(reports.values());
  const merged = new Map(reports);
  for (const report of await listEditorialReports()) merged.set(report.id, report);
  return Array.from(merged.values());
}

export async function getReportForEdit(id: string) {
  const stored = env.EDITORIAL_STORE === "database" ? await findEditorialReport(id) : null;
  if (stored) return { report: stored.snapshot, version: stored.version, objectKey: stored.pdf_object_key };
  const report = reports.get(id);
  return report ? { report, version: null, objectKey: null } : null;
}

export async function getReportById(id: string) {
  return (await getReportForEdit(id))?.report ?? null;
}

export async function saveReport(report: Report, version: number | null, audit: AuditInput, objectKey?: string) {
  const event = createAuditEvent(audit);
  if (env.EDITORIAL_STORE === "database") await writeEditorialChange(report, version, event, objectKey);
  else {
    reports.set(report.id, report);
    appendMemoryAudit(event);
  }
}

export function resetReportsStore() {
  reports.clear();
  for (const [id, report] of buildSeedReports()) reports.set(id, report);
}
