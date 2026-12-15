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

export type ReportFileState = {
  uploaded: boolean;
  malwareScanStatus: "pending" | "clean" | "flagged" | "failed";
  id?: string | null;
  originalFilename?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
};

export type ReportActor = {
  id: string;
  name: string;
  role: RoleCode;
};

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
