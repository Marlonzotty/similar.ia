import type { Report } from "@similiaria/domain";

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

export function listReports() {
  return Array.from(reports.values());
}

export function getReportById(id: string) {
  return reports.get(id) ?? null;
}

export function saveReport(report: Report) {
  reports.set(report.id, report);
  return report;
}

export function resetReportsStore() {
  reports.clear();

  for (const [id, report] of buildSeedReports()) {
    reports.set(id, report);
  }
}
