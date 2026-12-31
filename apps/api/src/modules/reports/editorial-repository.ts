import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import type { Report } from "@similiaria/domain";
import { queryDatabase, withTransaction } from "../../db/client";
import type { AuditLogEntry } from "../audit/store";

export type EditorialRow = {
  snapshot: Report;
  version: number;
  pdf_object_key: string | null;
};

export class EditorialConflictError extends Error {
  readonly statusCode = 409;
  constructor() {
    super("Outro usuário alterou este laudo. Recarregue antes de tentar de novo.");
  }
}

export class EditorialScanReplayError extends Error {
  readonly statusCode = 409;
  constructor() { super("Comprovante de scan já utilizado. Gere outro comprovante."); }
}

export async function hasUsedScanReceipt(receiptId: string) {
  const result = await queryDatabase("SELECT 1 FROM editorial_audit_events WHERE action='report.file.uploaded' AND payload ? 'scanReceiptId' AND payload->>'scanReceiptId'=$1 LIMIT 1", [receiptId]);
  return Boolean(result.rowCount);
}

export async function prepareEditorialSchema() {
  const root=basename(process.cwd()).toLowerCase()==="api"?resolve(process.cwd(),"../.."):process.cwd();
  const sql=await readFile(resolve(root,"infra/db/editorial.sql"),"utf8");
  await withTransaction(async c=>{await c.query(sql);});
  await verifyEditorialSchema();
}

export async function verifyEditorialSchema() {
  await queryDatabase("SELECT id, snapshot, version, pdf_object_key FROM editorial_reports LIMIT 0");
  await queryDatabase("SELECT id, actor_user_id, entity_id, action, payload, created_at FROM editorial_audit_events LIMIT 0");
}

export async function findEditorialReport(id: string) {
  const result = await queryDatabase<EditorialRow>(
    "SELECT snapshot, version, pdf_object_key FROM editorial_reports WHERE id=$1", [id]
  );
  return result.rows[0] ?? null;
}

export async function listEditorialReports() {
  const result = await queryDatabase<Pick<EditorialRow, "snapshot">>("SELECT snapshot FROM editorial_reports");
  return result.rows.map(({ snapshot }) => snapshot);
}

const writeEventSql = `INSERT INTO editorial_audit_events(id,actor_user_id,entity_id,action,payload,created_at)
  VALUES($1,$2,$3,$4,$5,$6)`;
function eventParameters(event: AuditLogEntry) {
  return [event.id, event.actorUserId, event.entityId, event.action, JSON.stringify(event.payload), event.createdAt];
}

export async function writeEditorialAudit(event: AuditLogEntry) {
  await queryDatabase(writeEventSql, eventParameters(event));
}

export async function listEditorialAudit() {
  const result = await queryDatabase<{
    id: string; actor_user_id: string; entity_id: string; action: string; payload: AuditLogEntry["payload"]; created_at: Date;
  }>("SELECT * FROM editorial_audit_events ORDER BY created_at DESC, id DESC LIMIT 500");
  return result.rows.map((row): AuditLogEntry => ({
    id: row.id, actorUserId: row.actor_user_id, entityId: row.entity_id, entityType: "report",
    action: row.action, payload: row.payload, createdAt: row.created_at.toISOString()
  }));
}

export async function writeEditorialChange(report: Report, expectedVersion: number | null, event: AuditLogEntry, objectKey?: string) {
  try {
    await withTransaction(async (client) => {
      const updated = expectedVersion === null
        ? await client.query(
          "INSERT INTO editorial_reports(id,snapshot,pdf_object_key) VALUES($1,$2,$3) ON CONFLICT (id) DO NOTHING",
          [report.id, JSON.stringify(report), objectKey ?? null]
        )
        : await client.query(
          `UPDATE editorial_reports SET snapshot=$2, pdf_object_key=COALESCE($3,pdf_object_key),
            version=version+1, updated_at=NOW() WHERE id=$1 AND version=$4`,
          [report.id, JSON.stringify(report), objectKey ?? null, expectedVersion]
        );
      if (updated.rowCount !== 1) throw new EditorialConflictError();
      await client.query(writeEventSql, eventParameters(event));
    });
  } catch (error) {
    if (error instanceof EditorialConflictError) throw error;
    if ((error as { code?: string; constraint?: string })?.code === "23505" &&
        (error as { constraint?: string }).constraint === "editorial_audit_scan_receipt_once_idx") {
      throw new EditorialScanReplayError();
    }
    // Constraint errors can contain the entire JSON snapshot; do not send these to the request logger.
    throw new Error("Editorial transaction failed");
  }
}
