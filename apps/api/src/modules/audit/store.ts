export type AuditLogEntry = {
  id: string;
  actorUserId: string;
  entityType: "report";
  entityId: string;
  action: string;
  payload: Record<string, unknown>;
  createdAt: string;
};

const auditLogEntries: AuditLogEntry[] = [];

export function addAuditLog(entry: Omit<AuditLogEntry, "id" | "createdAt">) {
  const created = {
    ...entry,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString()
  };

  auditLogEntries.unshift(created);

  return created;
}

export function listAuditLogs() {
  return auditLogEntries;
}

export function resetAuditLogStore() {
  auditLogEntries.length = 0;
}
