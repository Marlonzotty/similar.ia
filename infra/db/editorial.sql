-- Keep imported/legacy and editorial tables independent. No backfill or deletes.
CREATE TABLE IF NOT EXISTS editorial_reports (
  id TEXT PRIMARY KEY,
  snapshot JSONB NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  pdf_object_key TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT editorial_document_before_publication CHECK (
    snapshot->>'status' IS DISTINCT FROM 'published'
    OR (
      pdf_object_key IS NOT NULL
      AND (snapshot->'file'->>'uploaded') IS NOT DISTINCT FROM 'true'
      AND (snapshot->'file'->>'malwareScanStatus') IS NOT DISTINCT FROM 'clean'
      AND (snapshot->>'anonymizationStatus') IS NOT DISTINCT FROM 'sanitized'
      AND (snapshot->>'isSensitive') IS NOT DISTINCT FROM 'false'
      AND (snapshot->>'hasPersonalData') IS NOT DISTINCT FROM 'false'
      AND COALESCE((snapshot->>'creditCost') ~ '^(100|[1-9][0-9]?)$', FALSE)
    )
  )
);

-- Existing imported reports can emit read events without an editorial row.
CREATE TABLE IF NOT EXISTS editorial_audit_events (
  id UUID PRIMARY KEY,
  actor_user_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS editorial_audit_events_entity_time_idx
  ON editorial_audit_events(entity_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS editorial_audit_events_time_idx
  ON editorial_audit_events(created_at DESC, id DESC);

-- Receipt IDs are consumed atomically with the report/file change and audit event.
-- Existing audit events have no scanReceiptId and are not touched.
CREATE UNIQUE INDEX IF NOT EXISTS editorial_audit_scan_receipt_once_idx
  ON editorial_audit_events ((payload->>'scanReceiptId'))
  WHERE action='report.file.uploaded' AND payload ? 'scanReceiptId';
