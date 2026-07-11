import type { Report, ReportActor, ReportDetail, ReportTransition, RoleCode } from "@similiaria/domain";
import { canTransitionReport } from "@similiaria/domain";
import { addAuditLog } from "../audit/store";
import { deleteReportFile, getReportFile, saveReportFile } from "../files/store";
import { getReportById, listReports, saveReport } from "./store";
import type { CreateReportInput, UpdateReportInput } from "./schemas";

const timestamp = () => new Date().toISOString();

export function getReportCreditCost(report: Report) {
  return report.creditCost ?? 1;
}

function buildDraftReport(input: CreateReportInput, actor: ReportActor): Report {
  const createdAt = timestamp();

  return {
    id: crypto.randomUUID(),
    title: input.title,
    jobTitle: input.jobTitle,
    cboCode: input.cboCode,
    cnaeCode: input.cnaeCode,
    stateCode: input.stateCode,
    regionCode: input.regionCode,
    workActivity: input.workActivity,
    documentYear: input.documentYear,
    documentType: input.documentType,
    thesisType: input.thesisType,
    sourceName: input.sourceName,
    technicalSummary: input.technicalSummary,
    conclusionText: input.conclusionText,
    harmfulAgentIds: input.harmfulAgentIds,
    status: "draft",
    isSensitive: input.isSensitive,
    hasPersonalData: input.hasPersonalData,
    anonymizationStatus: input.anonymizationStatus,
    createdBy: actor.id,
    reviewedBy: null,
    publishedAt: null,
    archivedAt: null,
    reviewNote: null,
    qualityScore: input.qualityScore ?? null,
    qualityNotes: input.qualityNotes ?? null,
    creditCost: input.creditCost ?? 1,
    file: {
      uploaded: false,
      malwareScanStatus: "pending",
      id: null,
      originalFilename: null,
      mimeType: null,
      sizeBytes: null
    },
    createdAt,
    updatedAt: createdAt
  };
}

export function listReportsService() {
  return listReports();
}

export function getReportService(id: string) {
  return getReportById(id);
}

export function canAccessReport(report: Report, role: RoleCode) {
  return role !== "client" || report.status === "published";
}

export function buildReportDetail(report: Report): ReportDetail {
  return {
    id: report.id,
    title: report.title,
    jobTitle: report.jobTitle,
    cboCode: report.cboCode,
    cnaeCode: report.cnaeCode,
    stateCode: report.stateCode,
    regionCode: report.regionCode,
    workActivity: report.workActivity,
    documentYear: report.documentYear,
    documentType: report.documentType,
    thesisType: report.thesisType,
    sourceName: report.sourceName,
    technicalSummary: report.technicalSummary,
    conclusionText: report.conclusionText,
    harmfulAgentIds: report.harmfulAgentIds,
    status: report.status,
    reviewNote: report.reviewNote,
    publishedAt: report.publishedAt,
    updatedAt: report.updatedAt,
    creditCost: getReportCreditCost(report),
    file: {
      uploaded: report.file.uploaded,
      originalFilename: report.file.originalFilename ?? null,
      mimeType: report.file.mimeType ?? null,
      sizeBytes: report.file.sizeBytes ?? null
    }
  };
}

export function createReportService(input: CreateReportInput, actor: ReportActor) {
  const report = buildDraftReport(input, actor);
  saveReport(report);

  addAuditLog({
    actorUserId: actor.id,
    entityType: "report",
    entityId: report.id,
    action: "report.created",
    payload: {
      status: report.status,
      title: report.title
    }
  });

  return report;
}

export function updateReportService(id: string, input: UpdateReportInput, actor: ReportActor) {
  const report = getReportById(id);

  if (!report) {
    return null;
  }

  const updated: Report = {
    ...report,
    ...input,
    updatedAt: timestamp()
  };

  saveReport(updated);

  addAuditLog({
    actorUserId: actor.id,
    entityType: "report",
    entityId: updated.id,
    action: "report.updated",
    payload: {
      changedFields: Object.keys(input)
    }
  });

  return updated;
}

type AttachReportFileInput = {
  filename: string;
  mimeType: "application/pdf";
  sizeBytes: number;
  bytes?: Buffer;
};

export function attachReportFileService(id: string, input: AttachReportFileInput, actor: ReportActor) {
  const report = getReportById(id);

  if (!report) {
    return {
      kind: "not_found" as const
    };
  }

  const updated: Report = {
    ...report,
    file: {
      uploaded: true,
      malwareScanStatus: "clean",
      id: crypto.randomUUID(),
      originalFilename: input.filename,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes
    },
    updatedAt: timestamp()
  };

  saveReport(updated);

  if (input.bytes) {
    saveReportFile(id, {
      filename: input.filename,
      mimeType: input.mimeType,
      bytes: input.bytes
    });
  } else {
    deleteReportFile(id);
  }

  addAuditLog({
    actorUserId: actor.id,
    entityType: "report",
    entityId: updated.id,
    action: "report.file.uploaded",
    payload: {
      filename: input.filename,
      sizeBytes: input.sizeBytes,
      mimeType: input.mimeType
    }
  });

  return {
    kind: "success" as const,
    file: {
      fileId: updated.file.id,
      ocrStatus: "not_started" as const,
      scanStatus: updated.file.malwareScanStatus
    }
  };
}

function nextStatusFor(transition: ReportTransition): Report["status"] {
  switch (transition) {
    case "submit_review":
      return "pending_review";
    case "request_complement":
      return "needs_complement";
    case "approve":
      return "approved";
    case "reject":
      return "rejected";
    case "publish":
      return "published";
    case "archive":
      return "archived";
  }
}

export function transitionReportService(
  id: string,
  transition: ReportTransition,
  actor: ReportActor,
  note?: string
) {
  const report = getReportById(id);

  if (!report) {
    return {
      kind: "not_found" as const
    };
  }

  const validation = canTransitionReport(report, transition, actor.role, note);

  if (!validation.ok) {
    return {
      kind: "invalid" as const,
      reason: validation.reason
    };
  }

  const status = nextStatusFor(transition);
  const updated: Report = {
    ...report,
    status,
    reviewedBy: actor.role === "client" ? report.reviewedBy : actor.id,
    reviewNote: note ?? report.reviewNote,
    publishedAt: transition === "publish" ? timestamp() : report.publishedAt,
    archivedAt: transition === "archive" ? timestamp() : report.archivedAt,
    updatedAt: timestamp()
  };

  saveReport(updated);

  addAuditLog({
    actorUserId: actor.id,
    entityType: "report",
    entityId: updated.id,
    action: `report.${transition}`,
    payload: {
      fromStatus: report.status,
      toStatus: updated.status,
      note: note ?? null
    }
  });

  return {
    kind: "success" as const,
    report: updated
  };
}

export function buildReportDownloadContent(report: Report) {
  const storedFile = getReportFile(report.id);

  if (storedFile) {
    return storedFile.bytes;
  }

  const lines = [
    "SIMILIARIA PDF PLACEHOLDER",
    `Titulo: ${report.title}`,
    `Funcao: ${report.jobTitle}`,
    `Ano: ${report.documentYear}`,
    `Resumo tecnico: ${report.technicalSummary}`,
    `Conclusao: ${report.conclusionText}`
  ];

  return Buffer.from(lines.join("\n"), "utf8");
}

export function logReportViewed(report: Report, actor: ReportActor) {
  addAuditLog({
    actorUserId: actor.id,
    entityType: "report",
    entityId: report.id,
    action: "report.viewed",
    payload: {
      status: report.status
    }
  });
}

export function logReportDownloadRequested(report: Report, actor: ReportActor) {
  addAuditLog({
    actorUserId: actor.id,
    entityType: "report",
    entityId: report.id,
    action: "report.download.requested",
    payload: {
      filename: report.file.originalFilename,
      status: report.status
    }
  });
}
