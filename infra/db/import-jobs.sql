CREATE TABLE IF NOT EXISTS raw_laud_import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  publication_revoked_at TIMESTAMPTZ,
  auto_publish_credit_cost INTEGER CHECK (auto_publish_credit_cost BETWEEN 1 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE raw_laud_import_jobs ADD COLUMN IF NOT EXISTS auto_publish_credit_cost INTEGER CHECK (auto_publish_credit_cost BETWEEN 1 AND 100);
ALTER TABLE raw_laud_import_jobs ADD COLUMN IF NOT EXISTS publication_revoked_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS raw_laud_import_jobs_admin_idx ON raw_laud_import_jobs(admin_id);
CREATE TABLE IF NOT EXISTS raw_laud_import_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES raw_laud_import_jobs(id) ON DELETE CASCADE,
  checksum_sha256 CHAR(64) NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes BETWEEN 1 AND 209715200),
  filename TEXT NOT NULL,
  source_key TEXT NOT NULL,
  document_id UUID REFERENCES raw_laud_documents(id) ON DELETE SET NULL,
  result VARCHAR(16) CHECK (result IN ('imported','duplicate')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(job_id, checksum_sha256)
);
