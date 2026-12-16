CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS ingestion_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_root TEXT NOT NULL,
  status VARCHAR(30) NOT NULL CHECK (status IN ('running', 'completed', 'completed_with_errors', 'failed')),
  discovered_count INTEGER NOT NULL DEFAULT 0,
  processed_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS raw_laud_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checksum_sha256 CHAR(64) NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  archived_path TEXT NOT NULL,
  searchable_pdf_path TEXT,
  size_bytes BIGINT NOT NULL,
  page_count INTEGER,
  detected_text_pages INTEGER NOT NULL DEFAULT 0,
  detected_sparse_pages INTEGER NOT NULL DEFAULT 0,
  ocr_applied BOOLEAN NOT NULL DEFAULT FALSE,
  ocr_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (
    ocr_status IN ('pending', 'processing', 'not_required', 'done', 'failed')
  ),
  extraction_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (
    extraction_status IN ('pending', 'processing', 'done', 'failed')
  ),
  analysis_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (
    analysis_status IN ('pending', 'processing', 'done', 'failed', 'blocked_no_key')
  ),
  embedding_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (
    embedding_status IN ('pending', 'processing', 'done', 'failed', 'blocked_no_key')
  ),
  extracted_text TEXT,
  text_character_count BIGINT NOT NULL DEFAULT 0,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  analysis_text TEXT,
  analysis_model VARCHAR(120),
  quality_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (
    quality_status IN ('pending', 'passed', 'needs_review', 'failed')
  ),
  quality_notes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  approval_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved')),
  approved_at TIMESTAMPTZ,
  approved_by TEXT,
  processing_attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_raw_laud_documents_ocr_status ON raw_laud_documents(ocr_status);
CREATE INDEX IF NOT EXISTS idx_raw_laud_documents_extraction_status ON raw_laud_documents(extraction_status);
CREATE INDEX IF NOT EXISTS idx_raw_laud_documents_analysis_status ON raw_laud_documents(analysis_status);
CREATE INDEX IF NOT EXISTS idx_raw_laud_documents_quality_status ON raw_laud_documents(quality_status);
CREATE INDEX IF NOT EXISTS idx_raw_laud_documents_full_text
  ON raw_laud_documents USING GIN (to_tsvector('portuguese', COALESCE(extracted_text, '')));

CREATE TABLE IF NOT EXISTS raw_laud_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES raw_laud_documents(id) ON DELETE CASCADE,
  source_path TEXT NOT NULL UNIQUE,
  relative_path TEXT NOT NULL,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_raw_laud_sources_document ON raw_laud_sources(document_id);

CREATE TABLE IF NOT EXISTS raw_laud_pages (
  document_id UUID NOT NULL REFERENCES raw_laud_documents(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL,
  text_content TEXT NOT NULL,
  character_count INTEGER NOT NULL,
  alphanumeric_ratio NUMERIC(7, 6) NOT NULL,
  quality_status VARCHAR(30) NOT NULL CHECK (quality_status IN ('textual', 'sparse', 'empty', 'low_quality')),
  PRIMARY KEY (document_id, page_number)
);

CREATE TABLE IF NOT EXISTS raw_laud_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES raw_laud_documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  page_start INTEGER NOT NULL,
  page_end INTEGER NOT NULL,
  text_content TEXT NOT NULL,
  embedding DOUBLE PRECISION[],
  embedding_model VARCHAR(120),
  UNIQUE (document_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_raw_laud_chunks_document ON raw_laud_chunks(document_id, chunk_index);

CREATE TABLE IF NOT EXISTS ingestion_run_documents (
  run_id UUID NOT NULL REFERENCES ingestion_runs(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES raw_laud_documents(id) ON DELETE CASCADE,
  status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'done', 'failed', 'duplicate')),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  error_message TEXT,
  PRIMARY KEY (run_id, document_id)
);

-- Mantem a migracao segura para bancos locais que ja possuem a tabela criada.
ALTER TABLE raw_laud_documents ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) NOT NULL DEFAULT 'pending';
ALTER TABLE raw_laud_documents ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE raw_laud_documents ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE raw_laud_documents ADD COLUMN IF NOT EXISTS commercial_report_id TEXT;
ALTER TABLE raw_laud_documents ADD COLUMN IF NOT EXISTS commercial_status VARCHAR(20) NOT NULL DEFAULT 'unlinked';
ALTER TABLE raw_laud_documents ADD COLUMN IF NOT EXISTS commercial_credit_cost INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'raw_laud_documents_approval_status_check'
  ) THEN
    ALTER TABLE raw_laud_documents
      ADD CONSTRAINT raw_laud_documents_approval_status_check
      CHECK (approval_status IN ('pending', 'approved'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_raw_laud_documents_approval_status ON raw_laud_documents(approval_status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_raw_laud_documents_commercial_report
  ON raw_laud_documents(commercial_report_id)
  WHERE commercial_report_id IS NOT NULL;

UPDATE raw_laud_documents
   SET commercial_report_id = id::TEXT,
       commercial_status = 'published',
       commercial_credit_cost = COALESCE(commercial_credit_cost, 1),
       updated_at = NOW()
 WHERE approval_status = 'approved'
   AND commercial_report_id IS NULL;

CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(160) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  email_verified_at TIMESTAMPTZ,
  role VARCHAR(20) NOT NULL DEFAULT 'client' CHECK (role = 'client'),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_wallets (
  user_id TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE app_users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

-- Staff access is granted out of band to verified, named accounts.
CREATE TABLE IF NOT EXISTS app_user_staff (
  user_id UUID PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'reviewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  laud_id TEXT,
  kind VARCHAR(30) NOT NULL CHECK (kind IN ('signup', 'grant', 'purchase', 'consumption', 'refund', 'adjustment')),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  balance_before INTEGER NOT NULL CHECK (balance_before >= 0),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_transactions_user_created_at
  ON credit_transactions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_laud_access (
  user_id TEXT NOT NULL,
  laud_id TEXT NOT NULL,
  credit_cost INTEGER NOT NULL CHECK (credit_cost > 0),
  access_count INTEGER NOT NULL DEFAULT 1 CHECK (access_count > 0),
  total_credits_spent INTEGER NOT NULL CHECK (total_credits_spent >= 0),
  first_access_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_access_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, laud_id)
);

CREATE INDEX IF NOT EXISTS idx_user_laud_access_user_last_access
  ON user_laud_access(user_id, last_access_at DESC);

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user
  ON email_verification_tokens(user_id, created_at DESC);
