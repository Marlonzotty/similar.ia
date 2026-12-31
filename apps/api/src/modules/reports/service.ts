import type { EditorialScanReceipt, Report, ReportActor, ReportDetail, ReportTransition, RoleCode } from "@similiaria/domain";
import { canTransitionReport } from "@similiaria/domain";
import { addAuditLog } from "../audit/store";
import { deleteReportFile, getReportFile, saveReportFile } from "../files/store";
import { getReportById, getReportForEdit, listReports, saveReport } from "./store";
import { env } from "../../config/env";
import { putEditorialPdf, getEditorialPdfStream, getVerifiedEditorialPdf, verifyEditorialPdf } from "../files/object-storage";
import { scanEditorialPdf } from "../files/editorial-scan";
import { EditorialScanReplayError, findEditorialReport, hasUsedScanReceipt } from "./editorial-repository";
import { pdfDigest, verifyCleanReceipt } from "../files/editorial-scan-receipt";
import { clientVisibleReport, importedEditorialMetadataReady } from "./public-projection";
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

export function buildReportDetail(report: Report, role: RoleCode = "admin"): ReportDetail {
  if (role === "client") report = clientVisibleReport(report);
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

export async function createReportService(input: CreateReportInput, actor: ReportActor) {
  const report = buildDraftReport(input, actor);
  await saveReport(report, null, {
    actorUserId: actor.id,
    entityType: "report",
    entityId: report.id,
    action: "report.created",
    payload: {
      status: report.status
    }
  });

  return report;
}

export async function updateReportService(id: string, input: UpdateReportInput, actor: ReportActor) {
  const current = await getReportForEdit(id);
  if (!current) return null;
  const { report, version } = current;
  const changedFields = (Object.keys(input) as (keyof UpdateReportInput)[])
    .filter((key) => JSON.stringify(input[key]) !== JSON.stringify(report[key]));
  if (!changedFields.length) return report;
  if (env.EDITORIAL_STORE === "database" && report.status === "published" && !current.objectKey) {
    throw Object.assign(new Error("Este laudo do acervo precisa de um cadastro editorial próprio para ser alterado."), { statusCode: 409 });
  }
  const returnToDraft = env.EDITORIAL_STORE === "database" && ["published", "approved", "pending_review"].includes(report.status);
  const updated: Report = {
    ...report,
    ...input,
    ...(returnToDraft ? { status: "draft", publishedAt: null, reviewedBy: null, anonymizationStatus: "pending" } as const : {}),
    updatedAt: timestamp()
  };

  await saveReport(updated, version, {
    actorUserId: actor.id,
    entityType: "report",
    entityId: updated.id,
    action: "report.updated",
    payload: {
      changedFields,
      status: updated.status
    }
  });

  return updated;
}

type AttachReportFileInput = {
  filename: string;
  mimeType: "application/pdf";
  sizeBytes: number;
  bytes?: Buffer;
  scanReceipt?: EditorialScanReceipt;
};

export async function attachReportFileService(id: string, input: AttachReportFileInput, actor: ReportActor) {
  const current = await getReportForEdit(id);
  if (!current) return { kind: "not_found" as const };
  const { report, version } = current;
  const persistent = env.EDITORIAL_STORE === "database";
  if (persistent && !input.bytes) return { kind: "missing_file" as const };
  if (input.scanReceipt && (!persistent || env.EDITORIAL_CLAMSCAN_PATH || !input.bytes)) return { kind: "receipt_invalid" as const };
  const fileId = crypto.randomUUID();
  let objectKey: string | undefined;
  let scanStatus: Report["file"]["malwareScanStatus"] = "clean";
  let scanReceipt: EditorialScanReceipt | undefined;
  const sha256 = persistent && input.bytes ? pdfDigest(input.bytes) : undefined;
  if (persistent && input.bytes) {
    if (input.scanReceipt) {
      const verified = verifyCleanReceipt(input.scanReceipt, id, input.bytes, env.EDITORIAL_SCAN_PUBLIC_KEY);
      if (!verified) return { kind: "receipt_invalid" as const };
      if (await hasUsedScanReceipt(verified.receiptId)) return { kind: "receipt_replayed" as const };
      scanReceipt = verified;
      scanStatus = "clean";
    } else {
      scanStatus = await scanEditorialPdf(input.bytes);
    }
    if (scanStatus === "flagged") return { kind: "file_flagged" as const };
    try { objectKey = await putEditorialPdf(id, fileId, input.bytes); }
    catch { return { kind: "storage_unavailable" as const }; }
  }

  const updated: Report = {
    ...report,
    ...(persistent ? { status: "draft", publishedAt: null, archivedAt: null, reviewedBy: null, anonymizationStatus: "pending" } as const : {}),
    file: {
      uploaded: true,
      malwareScanStatus: scanStatus,
      id: fileId,
      originalFilename: input.filename,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      ...(sha256 ? { sha256 } : {}),
      ...(scanReceipt ? { scanReceipt } : {})
    },
    updatedAt: timestamp()
  };

  try {
    await saveReport(updated, version, {
      actorUserId: actor.id,
      entityType: "report",
      entityId: updated.id,
      action: "report.file.uploaded",
      payload: { fileId, sizeBytes: input.sizeBytes, scanStatus, status: updated.status,
        ...(sha256 ? { sha256 } : {}),
        ...(scanReceipt ? { scanReceiptId: scanReceipt.receiptId, scannedAt: scanReceipt.scannedAt, definitionsAt: scanReceipt.definitionsAt,
          definitionsVersion: scanReceipt.definitionsVersion, engineVersion: scanReceipt.engineVersion } : {}) }
    }, objectKey);
  } catch (error) {
    if (error instanceof EditorialScanReplayError) return { kind: "receipt_replayed" as const };
    throw error;
  }

  if (!persistent) {
    if (input.bytes) saveReportFile(id, { filename: input.filename, mimeType: input.mimeType, bytes: input.bytes });
    else deleteReportFile(id);
  }
  return {
    kind: "success" as const,
    file: { fileId, ocrStatus: "not_started" as const, scanStatus }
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

export async function transitionReportService(
  id: string,
  transition: ReportTransition,
  actor: ReportActor,
  note?: string,
  expectedPublication?: { updatedAt:string; creditCost:number }
) {
  const current = await getReportForEdit(id);
  if (!current) return { kind: "not_found" as const };
  const { report, version, objectKey } = current;
  if(expectedPublication && (report.updatedAt!==expectedPublication.updatedAt || report.creditCost!==expectedPublication.creditCost)){
    return {kind:"invalid" as const,reason:"O laudo ou o custo foi alterado; revise antes de publicar."};
  }
  if (env.EDITORIAL_STORE === "database" && transition === "publish") {
    if (!importedEditorialMetadataReady(report)) return { kind: "invalid" as const, reason: "Complete e revise a atividade, resumo e conclusão do laudo importado antes de publicar." };
    if (!objectKey || !report.file.id || report.hasPersonalData) {
      return { kind: "invalid" as const, reason: "Anexe o PDF editorial e confirme que o arquivo não contém dados pessoais antes de publicar." };
    }
  }

  const validation = canTransitionReport(report, transition, actor.role, note);

  if (!validation.ok) {
    return {
      kind: "invalid" as const,
      reason: validation.reason
    };
  }

  if (env.EDITORIAL_STORE === "database" && transition === "publish" && objectKey && report.file.id) {
    try {
      await verifyEditorialPdf(report.id, report.file.id, objectKey, report.file.sizeBytes);
      if (report.file.sha256) {
        const bytes = await getVerifiedEditorialPdf(report.id, report.file.id, objectKey, report.file.sizeBytes, report.file.sha256);
        if (report.file.scanReceipt && !verifyCleanReceipt(report.file.scanReceipt, report.id, bytes, env.EDITORIAL_SCAN_PUBLIC_KEY)) {
          return { kind: "invalid" as const, reason: "Comprovante de scan expirado ou inválido. Anexe novamente o PDF com um scan atualizado e revise." };
        }
      } else if (report.file.scanReceipt) {
        return { kind: "invalid" as const, reason: "Comprovante de scan sem integridade do PDF." };
      }
    } catch { return { kind: "invalid" as const, reason: "Não foi possível confirmar o PDF no armazenamento. Nada foi publicado." }; }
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

  await saveReport(updated, version, {
    actorUserId: actor.id,
    entityType: "report",
    entityId: updated.id,
    action: `report.${transition}`,
    payload: {
      fromStatus: report.status,
      toStatus: updated.status,
      hasReviewNote: Boolean(note)
    }
  });

  return {
    kind: "success" as const,
    report: updated
  };
}

export async function buildReportDownloadContent(report: Report): Promise<{ file: Buffer | NodeJS.ReadableStream | null; allowLegacy: boolean }> {
  if (env.EDITORIAL_STORE === "database") {
    const stored = await findEditorialReport(report.id);
    if (stored) {
      const key = stored.pdf_object_key;
      const fileId = report.file.id;
      if (!key || !fileId || stored.snapshot.file.id !== fileId || stored.snapshot.status !== report.status) {
        return { file: null, allowLegacy: false };
      }
      if (stored.snapshot.file.sha256) {
        return { file: await getVerifiedEditorialPdf(report.id, fileId, key, stored.snapshot.file.sizeBytes, stored.snapshot.file.sha256), allowLegacy: false };
      }
      if (stored.snapshot.file.scanReceipt) return { file: null, allowLegacy: false };
      return { file: await getEditorialPdfStream(report.id, fileId, key), allowLegacy: false };
    }
  }
  return { file: getReportFile(report.id)?.bytes ?? null, allowLegacy: true };
}

export function logReportViewed(report: Report, actor: ReportActor) {
  return addAuditLog({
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
  return addAuditLog({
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
