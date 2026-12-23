-- New installs only. Do not assign pre-existing unowned rows to an account.
DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['crm_leads', 'crm_clients', 'crm_processes', 'crm_client_documents', 'crm_message_templates', 'crm_social_posts', 'crm_ai_prompts', 'crm_playbook_steps'] LOOP
    IF to_regclass('public.' || name) IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = name
        AND column_name = 'owner_user_id' AND is_nullable = 'NO'
    ) THEN
      RAISE EXCEPTION 'Legacy CRM table % requires explicit review; migration stopped', name;
    END IF;
  END LOOP;
END $$;

-- CRM do escritorio (pipeline de leads, clientes, processos, documentos,
-- modelos de mensagens, redes sociais, prompts de IA e playbook).

CREATE TABLE IF NOT EXISTS crm_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id TEXT NOT NULL,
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

-- Agenda opcional de acompanhamento; não modifica os leads existentes.
ALTER TABLE crm_leads
  ADD COLUMN IF NOT EXISTS next_contact_at DATE,
  ADD COLUMN IF NOT EXISTS next_action VARCHAR(300);

CREATE TABLE IF NOT EXISTS crm_clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id TEXT NOT NULL,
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

-- Ficha opcional, sem preencher ou sobrescrever clientes antigos.
ALTER TABLE crm_clients
  ADD COLUMN IF NOT EXISTS intake_summary TEXT,
  ADD COLUMN IF NOT EXISTS pending_documents TEXT;

CREATE TABLE IF NOT EXISTS crm_processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id TEXT NOT NULL,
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

-- Metadados opcionais de prazos; preserva registros existentes.
ALTER TABLE crm_processes
  ADD COLUMN IF NOT EXISTS deadline_source VARCHAR(300),
  ADD COLUMN IF NOT EXISTS deadline_owner VARCHAR(120);

-- Vínculo explícito; não vincular registros históricos por nome.
ALTER TABLE crm_processes
  ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES crm_clients(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_crm_processes_status ON crm_processes(status);

CREATE TABLE IF NOT EXISTS crm_client_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id TEXT NOT NULL,
  client_name VARCHAR(200) NOT NULL,
  client_id UUID REFERENCES crm_clients(id) ON DELETE SET NULL,
  title VARCHAR(300) NOT NULL,
  file_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_client_documents_client_id
  ON crm_client_documents(client_id);

CREATE TABLE IF NOT EXISTS crm_message_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id TEXT NOT NULL,
  category VARCHAR(30) NOT NULL
    CHECK (category IN ('follow_up', 'primeiro_contato', 'pos_reuniao', 'whatsapp_objecao', 'captacao', 'remarketing')),
  title VARCHAR(300) NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_social_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id TEXT NOT NULL,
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

CREATE INDEX IF NOT EXISTS idx_crm_social_posts_scheduled_for ON crm_social_posts(scheduled_for);

CREATE TABLE IF NOT EXISTS crm_ai_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id TEXT NOT NULL,
  title VARCHAR(300) NOT NULL,
  purpose VARCHAR(300),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_playbook_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id TEXT NOT NULL,
  stage VARCHAR(40) NOT NULL
    CHECK (stage IN ('primeiro_contato', 'primeira_reuniao', 'primeira_reuniao_prospeccao', 'pos_contratacao', 'acompanhamento_processo', 'audiencia_instrucao', 'sentenca_encerramento', 'pos_venda', 'mensagens_captacao', 'remarketing')),
  title VARCHAR(300) NOT NULL,
  guidance TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_leads_owner ON crm_leads(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_clients_owner ON crm_clients(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_processes_owner ON crm_processes(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_client_documents_owner ON crm_client_documents(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_message_templates_owner ON crm_message_templates(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_social_posts_owner ON crm_social_posts(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_ai_prompts_owner ON crm_ai_prompts(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_playbook_steps_owner ON crm_playbook_steps(owner_user_id, created_at DESC);
