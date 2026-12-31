export const roleValues = ["admin", "reviewer", "client"] as const;
export type RoleCode = (typeof roleValues)[number];

export const reportStatusValues = [
  "draft",
  "pending_review",
  "needs_complement",
  "approved",
  "rejected",
  "published",
  "archived"
] as const;

export type ReportStatus = (typeof reportStatusValues)[number];

export const anonymizationStatusValues = [
  "not_required",
  "pending",
  "sanitized",
  "blocked"
] as const;

export type AnonymizationStatus = (typeof anonymizationStatusValues)[number];

// A receipt attests to the security scan only; it does not attest to privacy or editorial approval.
export type EditorialScanReceipt = {
  version: 1;
  receiptId: string;
  reportId: string;
  sha256: string;
  sizeBytes: number;
  scannedAt: string;
  definitionsAt: string;
  definitionsVersion: number;
  engineVersion: string;
  result: "clean";
  signature: string;
};

export type ReportFileState = {
  uploaded: boolean;
  malwareScanStatus: "pending" | "clean" | "flagged" | "failed";
  id?: string | null;
  originalFilename?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  sha256?: string;
  scanReceipt?: EditorialScanReceipt;
};

export type ReportActor = {
  id: string;
  name: string;
  role: RoleCode;
};

// A free preview contains only an allowlisted projection of OCR findings; no raw text.
export type CatalogPreview = {
  version: 1;
  sourceHash: string;
  cboCode: string;
  cnaeCode: string;
  stateCode: string;
  regionCode: string;
  documentYear: number;
  jobTitle: string;
  thesisType: string;
  themes: Array<{ id: string; label: string; page: number | null }>;
  evidence: Partial<Record<"cboCode" | "cnaeCode" | "stateCode" | "documentYear" | "jobTitle" | "thesisType", number | null>>;
  conflicts: string[];
  aiTheme: string | null;
  aiReviewed: boolean;
};

export type PublicCatalogPreview = Pick<CatalogPreview, "jobTitle" | "themes" | "evidence" | "conflicts" | "aiReviewed">;

export type Report = {
  id: string;
  title: string;
  jobTitle: string;
  cboCode: string;
  cnaeCode: string;
  stateCode: string;
  regionCode: string;
  workActivity: string;
  documentYear: number;
  documentType: string;
  thesisType: string;
  sourceName: string;
  technicalSummary: string;
  conclusionText: string;
  harmfulAgentIds: string[];
  status: ReportStatus;
  isSensitive: boolean;
  hasPersonalData: boolean;
  anonymizationStatus: AnonymizationStatus;
  createdBy: string;
  reviewedBy: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
  reviewNote: string | null;
  qualityScore: number | null;
  qualityNotes: string | null;
  creditCost?: number;
  catalogPreview?: CatalogPreview;
  file: ReportFileState;
  createdAt: string;
  updatedAt: string;
};

export type ReportSummary = {
  id: string;
  title: string;
  status: ReportStatus;
  stateCode: string;
  documentYear: number;
};

export type SearchFilters = {
  cnaeCodes: string[];
  cboCodes: string[];
  stateCodes: string[];
  years: number[];
  harmfulAgentIds: string[];
  documentTypes: string[];
  thesisTypes: string[];
};

export type SearchResultItem = {
  reportId: string;
  title: string;
  creditCost?: number;
  score: number;
  explanation: {
    matchedFields: string[];
    summary: string;
  };
  metadata: {
    stateCode: string;
    documentYear: number;
    thesisType: string;
    documentType: string;
    cboCode: string;
    cnaeCode: string;
    harmfulAgentIds: string[];
    preview?: PublicCatalogPreview;
  };
};

export type ReportDetail = {
  id: string;
  title: string;
  jobTitle: string;
  cboCode: string;
  cnaeCode: string;
  stateCode: string;
  regionCode: string;
  workActivity: string;
  documentYear: number;
  documentType: string;
  thesisType: string;
  sourceName: string;
  technicalSummary: string;
  conclusionText: string;
  harmfulAgentIds: string[];
  status: ReportStatus;
  reviewNote: string | null;
  publishedAt: string | null;
  updatedAt: string;
  creditCost?: number;
  creditsRemaining?: number;
  file: {
    uploaded: boolean;
    originalFilename: string | null;
    mimeType: string | null;
    sizeBytes: number | null;
  };
};

export type LegalTopicCitation = {
  field: "technicalSummary" | "conclusionText" | "workActivity" | "title" | "thesisType";
  excerpt: string;
};

export type LegalTopicsResponse = {
  status: "success" | "fallback";
  content: string;
  disclaimer: string;
  citations: LegalTopicCitation[];
  warnings: string[];
};

export type ReportTransition =
  | "submit_review"
  | "request_complement"
  | "approve"
  | "reject"
  | "publish"
  | "archive";

export type TransitionValidationResult =
  | { ok: true }
  | { ok: false; reason: string };

const transitionMatrix: Record<ReportTransition, ReportStatus[]> = {
  submit_review: ["draft", "needs_complement"],
  request_complement: ["pending_review"],
  approve: ["pending_review"],
  reject: ["pending_review"],
  publish: ["approved"],
  archive: ["published", "rejected"]
};

export function canTransitionReport(
  report: Report,
  transition: ReportTransition,
  actorRole: RoleCode,
  note?: string
): TransitionValidationResult {
  if (!transitionMatrix[transition].includes(report.status)) {
    return {
      ok: false,
      reason: `Transition ${transition} is not allowed from status ${report.status}.`
    };
  }

  if (transition === "submit_review") {
    if (!["admin", "reviewer"].includes(actorRole)) {
      return { ok: false, reason: "Only admin or reviewer can submit a report for review." };
    }

    if (!report.file.uploaded) {
      return { ok: false, reason: "A PDF must be attached before submitting for review." };
    }
  }

  if (transition === "request_complement" || transition === "reject") {
    if (!["admin", "reviewer"].includes(actorRole)) {
      return { ok: false, reason: "Only admin or reviewer can review a report." };
    }

    if (!note?.trim()) {
      return { ok: false, reason: "A reason is required for this transition." };
    }
  }

  if (transition === "approve") {
    if (!["admin", "reviewer"].includes(actorRole)) {
      return { ok: false, reason: "Only admin or reviewer can approve a report." };
    }
  }

  if (transition === "publish") {
    if (actorRole !== "admin") {
      return { ok: false, reason: "Only admin can publish a report." };
    }

    if (report.anonymizationStatus !== "sanitized") {
      return { ok: false, reason: "Only sanitized reports can be published." };
    }

    if (report.isSensitive) {
      return { ok: false, reason: "Sensitive reports cannot be published." };
    }

    if (report.file.malwareScanStatus !== "clean") {
      return { ok: false, reason: "File scan must be clean before publishing." };
    }

    const creditCost = report.creditCost ?? 0;
    if (!Number.isInteger(creditCost) || creditCost < 1 || creditCost > 100) {
      return { ok: false, reason: "A valid credit cost is required before publishing." };
    }
  }

  if (transition === "archive") {
    if (actorRole !== "admin") {
      return { ok: false, reason: "Only admin can archive a report." };
    }
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// CRM do escritorio
// Funcoes demonstradas no video de referencia (CRM em Notion compartilhado
// com o escritorio): pipeline de leads, clientes, processos em andamento,
// documentos do cliente, modelos de mensagens, redes sociais, prompts de IA
// e o playbook "Escritorio inteligente".

export const crmFollowUpStageValues = [
  "follow_up_1",
  "follow_up_2",
  "follow_up_3",
  "concluido"
] as const;
export type CrmFollowUpStage = (typeof crmFollowUpStageValues)[number];

export type CrmLead = {
  id: string;
  name: string;
  firstContactAt: string | null;
  phone: string;
  practiceArea: string;
  notes: string;
  source: string;
  lastContactAt: string | null;
  nextContactAt?: string | null;
  nextAction?: string;
  followUpStage: CrmFollowUpStage;
  quotedValue: number | null;
  createdAt: string;
  updatedAt: string;
};

export const crmClientStatusValues = [
  "aguardando_documentacao",
  "cobrar_documentacao",
  "documentacao_completa",
  "ativo",
  "encerrado"
] as const;
export type CrmClientStatus = (typeof crmClientStatusValues)[number];

export type CrmClient = {
  id: string;
  name: string;
  status: CrmClientStatus;
  intakeSummary?: string;
  pendingDocuments?: string;
  practiceArea: string;
  value: number | null;
  paymentMethod: string;
  phone: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export const crmProcessStatusValues = [
  "em_andamento",
  "concluido",
  "fase_recursal"
] as const;
export type CrmProcessStatus = (typeof crmProcessStatusValues)[number];

export type CrmProcess = {
  id: string;
  clientId?: string | null;
  clientName: string;
  court: string;
  caseNumber: string;
  filedAt: string | null;
  phase: string;
  responseDeadline: string | null;
  deadlineSource: string;
  deadlineOwner: string;
  status: CrmProcessStatus;
  createdAt: string;
  updatedAt: string;
};

export type CrmClientDocument = {
  id: string;
  clientName: string;
  clientId: string | null;
  title: string;
  fileUrl: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export const crmMessageCategoryValues = [
  "follow_up",
  "primeiro_contato",
  "pos_reuniao",
  "whatsapp_objecao",
  "captacao",
  "remarketing"
] as const;
export type CrmMessageCategory = (typeof crmMessageCategoryValues)[number];

export type CrmMessageTemplate = {
  id: string;
  category: CrmMessageCategory;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
};

export const crmSocialNetworkValues = ["instagram_tiktok", "facebook"] as const;
export type CrmSocialNetwork = (typeof crmSocialNetworkValues)[number];

export const crmSocialPostFormatValues = [
  "post",
  "reels",
  "reels_lofi",
  "story"
] as const;
export type CrmSocialPostFormat = (typeof crmSocialPostFormatValues)[number];

export const crmSocialPostStatusValues = [
  "nao_iniciada",
  "a_postar",
  "publicado"
] as const;
export type CrmSocialPostStatus = (typeof crmSocialPostStatusValues)[number];

export type CrmSocialPost = {
  id: string;
  network: CrmSocialNetwork;
  format: CrmSocialPostFormat;
  title: string;
  centralTheme: string;
  scheduledFor: string | null;
  status: CrmSocialPostStatus;
  notes: string;
  caption: string;
  inspirationUrl: string;
  createdAt: string;
  updatedAt: string;
};

export type CrmAiPrompt = {
  id: string;
  title: string;
  purpose: string;
  content: string;
  createdAt: string;
  updatedAt: string;
};

export const crmPlaybookStageValues = [
  "primeiro_contato",
  "primeira_reuniao",
  "primeira_reuniao_prospeccao",
  "pos_contratacao",
  "acompanhamento_processo",
  "audiencia_instrucao",
  "sentenca_encerramento",
  "pos_venda",
  "mensagens_captacao",
  "remarketing"
] as const;
export type CrmPlaybookStage = (typeof crmPlaybookStageValues)[number];

export type CrmPlaybookStep = {
  id: string;
  stage: CrmPlaybookStage;
  title: string;
  guidance: string;
  createdAt: string;
  updatedAt: string;
};

export const CRM_DOCUMENT_MIME_BY_EXTENSION = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
} as const;

export const CRM_DOCUMENT_MAX_BYTES = 15 * 1024 * 1024;

export function crmDocumentMimeForFilename(filename: string) {
  const match = /\.([a-z]+)$/i.exec(filename.toLowerCase());
  const extension = match?.[1];
  return extension && Object.hasOwn(CRM_DOCUMENT_MIME_BY_EXTENSION, extension)
    ? CRM_DOCUMENT_MIME_BY_EXTENSION[extension as keyof typeof CRM_DOCUMENT_MIME_BY_EXTENSION]
    : null;
}
