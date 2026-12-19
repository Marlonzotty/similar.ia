import { env } from "../../config/env";
import { listEditorialAudit, writeEditorialAudit } from "../reports/editorial-repository";

export type AuditLogEntry = {
  id: string;
  actorUserId: string;
  entityType: "report";
  entityId: string;
  action: string;
  payload: Record<string, unknown>;
  createdAt: string;
};
export type AuditInput = Omit<AuditLogEntry, "id" | "createdAt">;

const auditLogEntries: AuditLogEntry[] = [];

export function createAuditEvent(entry: AuditInput): AuditLogEntry {
  return { ...entry, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
}

export function appendMemoryAudit(event: AuditLogEntry) {
  auditLogEntries.unshift(event);
}

export async function addAuditLog(entry: AuditInput) {
  const event = createAuditEvent(entry);
  if (env.EDITORIAL_STORE === "database") await writeEditorialAudit(event);
  else appendMemoryAudit(event);
}

export async function listAuditLogs() {
  return env.EDITORIAL_STORE === "database" ? listEditorialAudit() : auditLogEntries;
}

export function resetAuditLogStore() {
  auditLogEntries.length = 0;
}
