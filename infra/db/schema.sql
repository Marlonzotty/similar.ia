CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(160) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('active', 'invited', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(20) NOT NULL UNIQUE CHECK (code IN ('admin', 'reviewer', 'client')),
  label VARCHAR(80) NOT NULL
);

CREATE TABLE user_roles (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE laud_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(220) NOT NULL,
  job_title VARCHAR(180) NOT NULL,
  cbo_code VARCHAR(20) NOT NULL,
  cnae_code VARCHAR(20) NOT NULL,
  state_code CHAR(2) NOT NULL,
  region_code VARCHAR(30) NOT NULL,
  work_activity TEXT NOT NULL,
  document_year SMALLINT NOT NULL,
  document_type VARCHAR(60) NOT NULL,
  thesis_type VARCHAR(80) NOT NULL,
  source_name VARCHAR(180) NOT NULL,
  technical_summary TEXT NOT NULL,
  conclusion_text TEXT NOT NULL,
  quality_score NUMERIC(5, 2),
  quality_notes TEXT,
  status VARCHAR(30) NOT NULL CHECK (
    status IN (
      'draft',
      'pending_review',
      'needs_complement',
      'approved',
      'rejected',
      'published',
      'archived'
    )
  ),
  is_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
  has_personal_data BOOLEAN NOT NULL DEFAULT FALSE,
  anonymization_status VARCHAR(20) NOT NULL CHECK (
    anonymization_status IN ('not_required', 'pending', 'sanitized', 'blocked')
  ),
  published_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES users(id),
  reviewed_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT laud_documents_published_requires_date
    CHECK (status <> 'published' OR published_at IS NOT NULL),
  CONSTRAINT laud_documents_published_requires_sanitized
    CHECK (status <> 'published' OR anonymization_status = 'sanitized'),
  CONSTRAINT laud_documents_published_requires_non_sensitive
    CHECK (status <> 'published' OR is_sensitive = FALSE)
);

CREATE INDEX idx_laud_documents_status ON laud_documents(status);
CREATE INDEX idx_laud_documents_cbo_code ON laud_documents(cbo_code);
CREATE INDEX idx_laud_documents_cnae_code ON laud_documents(cnae_code);
CREATE INDEX idx_laud_documents_state_region ON laud_documents(state_code, region_code);
CREATE INDEX idx_laud_documents_document_year ON laud_documents(document_year);

CREATE TABLE laud_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  laud_document_id UUID NOT NULL UNIQUE REFERENCES laud_documents(id) ON DELETE CASCADE,
  storage_key VARCHAR(255) NOT NULL UNIQUE,
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes BIGINT NOT NULL,
  checksum_sha256 CHAR(64) NOT NULL UNIQUE,
  ocr_status VARCHAR(20) NOT NULL CHECK (ocr_status IN ('not_started', 'processing', 'done', 'failed')),
  extraction_status VARCHAR(20) NOT NULL CHECK (extraction_status IN ('pending', 'extracted', 'failed')),
  malware_scan_status VARCHAR(20) NOT NULL CHECK (malware_scan_status IN ('pending', 'clean', 'flagged', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE harmful_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(60) NOT NULL UNIQUE,
  label VARCHAR(160) NOT NULL,
  category VARCHAR(80) NOT NULL
);

CREATE TABLE laud_document_harmful_agents (
  laud_document_id UUID NOT NULL REFERENCES laud_documents(id) ON DELETE CASCADE,
  harmful_agent_id UUID NOT NULL REFERENCES harmful_agents(id) ON DELETE CASCADE,
  PRIMARY KEY (laud_document_id, harmful_agent_id)
);

CREATE TABLE search_queries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  query_text TEXT,
  filters_json JSONB NOT NULL,
  results_count INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_search_queries_user_created_at ON search_queries(user_id, created_at DESC);

CREATE TABLE search_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  search_query_id UUID NOT NULL REFERENCES search_queries(id) ON DELETE CASCADE,
  laud_document_id UUID NOT NULL REFERENCES laud_documents(id),
  rank_position INTEGER NOT NULL,
  score NUMERIC(8, 4) NOT NULL,
  explanation_json JSONB NOT NULL
);

CREATE INDEX idx_search_results_query_rank ON search_results(search_query_id, rank_position);

CREATE TABLE legal_topic_generations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  laud_document_id UUID NOT NULL REFERENCES laud_documents(id),
  input_context_json JSONB NOT NULL,
  output_text TEXT NOT NULL,
  model_name VARCHAR(120) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('success', 'fallback', 'failed')),
  token_usage_input INTEGER,
  token_usage_output INTEGER,
  cost_minor_unit INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_legal_topic_generations_user_created_at
  ON legal_topic_generations(user_id, created_at DESC);
CREATE INDEX idx_legal_topic_generations_report
  ON legal_topic_generations(laud_document_id);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id),
  entity_type VARCHAR(60) NOT NULL,
  entity_id UUID NOT NULL,
  action VARCHAR(80) NOT NULL,
  payload_json JSONB NOT NULL,
  ip_hash VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_entity_created_at
  ON audit_logs(entity_type, entity_id, created_at DESC);
CREATE INDEX idx_audit_logs_actor_created_at
  ON audit_logs(actor_user_id, created_at DESC);

-- CRM do escritorio (pipeline de leads, clientes, processos, documentos,
-- modelos de mensagens, redes sociais, prompts de IA e playbook).

CREATE TABLE crm_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  first_contact_at DATE,
  phone VARCHAR(40),
  practice_area VARCHAR(120),
  notes TEXT,
  source VARCHAR(120),
  last_contact_at DATE,
  follow_up_stage VARCHAR(20) NOT NULL DEFAULT 'follow_up_1'
    CHECK (follow_up_stage IN ('follow_up_1', 'follow_up_2', 'follow_up_3', 'concluido')),
  quoted_value NUMERIC(12,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE crm_clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'aguardando_documentacao'
    CHECK (status IN ('aguardando_documentacao', 'cobrar_documentacao', 'documentacao_completa', 'ativo', 'encerrado')),
  practice_area VARCHAR(120),
  value NUMERIC(12,2),
  payment_method VARCHAR(120),
  phone VARCHAR(40),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE crm_processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_name VARCHAR(200) NOT NULL,
  court VARCHAR(20),
  case_number VARCHAR(60),
  filed_at DATE,
  phase VARCHAR(200),
  response_deadline DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'em_andamento'
    CHECK (status IN ('em_andamento', 'concluido', 'fase_recursal')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_crm_processes_status ON crm_processes(status);

CREATE TABLE crm_client_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_name VARCHAR(200) NOT NULL,
  title VARCHAR(300) NOT NULL,
  file_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE crm_message_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category VARCHAR(30) NOT NULL
    CHECK (category IN ('follow_up', 'primeiro_contato', 'pos_reuniao', 'whatsapp_objecao', 'captacao', 'remarketing')),
  title VARCHAR(300) NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE crm_social_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  network VARCHAR(20) NOT NULL CHECK (network IN ('instagram_tiktok', 'facebook')),
  format VARCHAR(20) NOT NULL DEFAULT 'post' CHECK (format IN ('post', 'reels', 'reels_lofi', 'story')),
  title VARCHAR(300) NOT NULL,
  central_theme VARCHAR(300),
  scheduled_for DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'nao_iniciada'
    CHECK (status IN ('nao_iniciada', 'a_postar', 'publicado')),
  notes TEXT,
  caption TEXT,
  inspiration_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_crm_social_posts_scheduled_for ON crm_social_posts(scheduled_for);

CREATE TABLE crm_ai_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(300) NOT NULL,
  purpose VARCHAR(300),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE crm_playbook_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stage VARCHAR(40) NOT NULL
    CHECK (stage IN ('primeiro_contato', 'primeira_reuniao', 'primeira_reuniao_prospeccao', 'pos_contratacao', 'acompanhamento_processo', 'audiencia_instrucao', 'sentenca_encerramento', 'pos_venda', 'mensagens_captacao', 'remarketing')),
  title VARCHAR(300) NOT NULL,
  guidance TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
