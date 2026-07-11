# SimilarIA - Spec Tecnica Implementavel

## 1. Resumo executivo

Esta especificacao transforma o [PRD.md](/c:/app/similia.ia/PRD.md:1) em um plano tecnico executavel para construir a plataforma SimilarIA com frontend React + TypeScript + Tailwind + shadcn/ui e backend Node.js, sem depender de n8n como motor principal. Como a workspace atual contem apenas o PRD e nao apresenta codebase validavel, a spec define uma estrutura inicial minima, com caminhos propostos, contratos de API, modelo de dados, workflow editorial, testes e plano de execucao.

Escolha final recomendada para avancar com o menor risco:
- Monorepo com `apps/web` e `apps/api`, porque a workspace esta vazia e o produto exige fronteiras claras entre cliente, admin e backend.
- Backend Node.js modular com API HTTP como camada central do fluxo operacional.
- Banco relacional para metadados, workflow e auditoria.
- Object storage para PDFs.
- Busca textual estruturada no MVP, com espaco para reranking semantico em etapa posterior.

## 2. Evidencias do repo usadas na decisao

| Decisao | Evidencia | Arquivo/trecho |
| --- | --- | --- |
| Tratar o repositorio como inicial/vazio | A workspace validavel nao continha arquivos de aplicacao quando o PRD foi escrito | [PRD.md](/c:/app/similia.ia/PRD.md:34) |
| Propor estrutura inicial em vez de adaptar base existente | O PRD registra ausencia de frontend, backend, scripts, auth, banco, testes e observabilidade validaveis no repo | [PRD.md](/c:/app/similia.ia/PRD.md:57) |
| Separar admin, cliente, busca e agente como modulos distintos | O PRD exige area administrativa, area do cliente, busca, e consumo por agente/API | [PRD.md](/c:/app/similia.ia/PRD.md:5), [PRD.md](/c:/app/similia.ia/PRD.md:17), [PRD.md](/c:/app/similia.ia/PRD.md:19) |
| Manter revisao humana obrigatoria antes da publicacao | O PRD define fluxo editorial e requisitos de revisao humana | [PRD.md](/c:/app/similia.ia/PRD.md:175), [PRD.md](/c:/app/similia.ia/PRD.md:227) |
| Adotar busca textual no MVP com opcao de evolucao semantica | O PRD recomenda busca textual no MVP e posterior reranking semantico | [PRD.md](/c:/app/similia.ia/PRD.md:348), [PRD.md](/c:/app/similia.ia/PRD.md:495) |
| Tratar LGPD, anonimização e segredo de justica como restricoes de produto | O PRD explicita seguranca, privacidade e exclusao de casos sensiveis | [PRD.md](/c:/app/similia.ia/PRD.md:354) |
| Usar identidade juridica premium, nao visual generico de IA | O PRD define tons bordo/bege/carvao e restricao contra estetica generica de IA | [PRD.md](/c:/app/similia.ia/PRD.md:391) |
| Registrar bloqueios e assumir apenas a menor decisao segura | O PRD encerra com questoes em aberto por ausencia de repo | [PRD.md](/c:/app/similia.ia/PRD.md:476) |

Evidencias adicionais da workspace atual:

| Decisao | Evidencia | Arquivo/trecho |
| --- | --- | --- |
| `Spec.md` precisa propor caminhos iniciais | `Get-ChildItem -Force` lista apenas `PRD.md` em `c:\app\similia.ia` | Workspace em 2026-06-02 |
| Nao ha estrutura de projeto validavel para reaproveitar | `rg --files` retorna apenas `PRD.md` | Workspace em 2026-06-02 |
| Nao ha repositorio git inicializado nesta pasta | `git status --short` retorna `fatal: not a git repository...` | Workspace em 2026-06-02 |

## 3. Arquitetura proposta/final

### frontend

Escolha final:
- React + TypeScript.
- Tailwind CSS para tokens utilitarios.
- shadcn/ui para primitives.
- App unica em `apps/web` com seccoes publicas, cliente e admin.

Trade-off curto:
- Um frontend unico simplifica design system, auth e compartilhamento de rotas.
- Dois frontends separados isolariam melhor admin e cliente, mas aumentariam custo inicial sem evidencia de necessidade no repo.

Estrutura proposta:

```text
apps/
  web/
    src/
      app/
        (public)/
        (client)/
        (admin)/
      components/
      features/
      lib/
      styles/
```

### backend

Escolha final:
- Node.js com API HTTP modular em `apps/api`.
- Arquitetura por modulos de dominio: `auth`, `users`, `reports`, `files`, `review`, `search`, `agent`, `audit`, `health`.

Trade-off curto:
- Framework minimalista reduz atrito inicial.
- Framework opinionado como NestJS ajudaria organizacao, mas seria uma decisao arbitraria sem evidencia do repo.

Estrutura proposta:

```text
apps/
  api/
    src/
      modules/
        auth/
        users/
        reports/
        files/
        review/
        search/
        agent/
        audit/
        health/
      lib/
      middleware/
      config/
```

### banco

Escolha final:
- Banco relacional.
- Tabelas normalizadas para usuarios, papeis, laudos, arquivos, revisoes, buscas, geracoes e auditoria.

Trade-off curto:
- Relacional atende melhor filtros estruturados, workflow e auditoria.
- Documento puro reduziria modelagem inicial, mas pioraria consistencia e filtros combinados.

### storage

Escolha final:
- Object storage com URLs assinadas para PDFs.
- Metadados no banco.

### busca

Escolha final:
- Busca textual e filtragem estruturada no MVP.
- Persistencia de termos normalizados e campos indexaveis.
- Evolucao posterior para reranking semantico via modulo `agent` ou servico dedicado.

### agente/API

Escolha final:
- O backend chama o agente/LLM por API controlada.
- O frontend nunca fala diretamente com o modelo.
- O modulo `agent` recebe contexto reduzido, aplica validacoes, logs, limites e fallback.

### auth

Escolha final:
- Sessao autenticada via backend com roles `admin`, `revisor`, `cliente`.
- Permissoes adicionais por acao no backend.

### observabilidade

Escolha final:
- Logs estruturados em backend.
- Eventos de produto no frontend.
- Auditoria imutavel para acoes administrativas e acessos sensiveis.

### bloqueios

- O repo nao define framework backend, ORM, banco, auth provider, storage provider nem ferramenta de teste.
- Decisao segura para seguir nesta spec: manter a arquitetura em nivel de contrato e caminhos propostos, sem travar bibliotecas que o repo ainda nao escolheu.

## 4. Arquivos a criar/modificar

| Caminho | Tipo | Descricao | Dependencia | Prioridade |
| --- | --- | --- | --- | --- |
| `/package.json` | criar | Manifest raiz do monorepo com workspaces e scripts globais | nenhuma | P0 |
| `/pnpm-workspace.yaml` ou equivalente | criar | Declaracao de workspaces | package manager escolhido | P0 |
| `/apps/web/package.json` | criar | Dependencias e scripts do frontend | manifest raiz | P0 |
| `/apps/api/package.json` | criar | Dependencias e scripts do backend | manifest raiz | P0 |
| `/apps/web/src/app/(public)/page.tsx` | criar | Landing institucional SimilarIA | app web | P1 |
| `/apps/web/src/app/(client)/search/page.tsx` | criar | Tela principal de busca do cliente | auth e API client | P1 |
| `/apps/web/src/app/(client)/reports/[id]/page.tsx` | criar | Visualizacao do laudo | API client | P1 |
| `/apps/web/src/app/(admin)/reports/page.tsx` | criar | Lista admin com filtros e status | auth e API client | P1 |
| `/apps/web/src/app/(admin)/reports/new/page.tsx` | criar | Cadastro de laudo | API client | P1 |
| `/apps/web/src/app/(admin)/reports/[id]/page.tsx` | criar | Revisao/edicao/publicacao | API client | P1 |
| `/apps/web/src/components/ui/*` | criar | Componentes base shadcn/ui instalados | Tailwind + shadcn | P1 |
| `/apps/web/src/components/layout/app-shell.tsx` | criar | Shell compartilhado para cliente/admin | auth frontend | P1 |
| `/apps/web/src/features/search/*` | criar | Busca, filtros, cards, estados de tela | API search | P1 |
| `/apps/web/src/features/reports/*` | criar | Formularios e visualizacao de laudo | API reports | P1 |
| `/apps/web/src/features/admin-review/*` | criar | Acoes de revisao e workflow | API review | P1 |
| `/apps/web/src/lib/api-client.ts` | criar | Cliente HTTP tipado | backend disponivel | P0 |
| `/apps/web/src/lib/auth.ts` | criar | Estado de sessao e guards de rota | API auth | P1 |
| `/apps/web/src/styles/globals.css` | criar | Tokens e regras base da marca SimilarIA | Tailwind | P0 |
| `/apps/web/tailwind.config.ts` | criar | Tema com tokens bordo/bege/carvao/dourado | Tailwind | P0 |
| `/apps/api/src/server.ts` | criar | Bootstrap HTTP do backend | config | P0 |
| `/apps/api/src/app.ts` | criar | Registro de middlewares e modulos | server | P0 |
| `/apps/api/src/config/env.ts` | criar | Carregamento e validacao de env vars | nenhuma | P0 |
| `/apps/api/src/middleware/auth.ts` | criar | Autenticacao e injecao de usuario | modulo auth | P1 |
| `/apps/api/src/middleware/require-role.ts` | criar | Gate de autorizacao por role | auth | P1 |
| `/apps/api/src/modules/auth/*` | criar | Login, sessao, refresh/logout se aplicavel | user storage | P1 |
| `/apps/api/src/modules/reports/*` | criar | CRUD e leitura de laudos | banco | P1 |
| `/apps/api/src/modules/files/*` | criar | Upload, validacao, storage e URLs assinadas | storage | P1 |
| `/apps/api/src/modules/review/*` | criar | Workflow editorial e historico | reports + audit | P1 |
| `/apps/api/src/modules/search/*` | criar | Busca textual, filtros e explicacao | banco/indexes | P1 |
| `/apps/api/src/modules/agent/*` | criar | Integracao com IA via API | env + logs | P2 |
| `/apps/api/src/modules/audit/*` | criar | Auditoria administrativa e de acesso | banco | P1 |
| `/apps/api/src/modules/health/*` | criar | Healthcheck e readiness | config | P2 |
| `/packages/domain/src/report.ts` | criar | Tipos, enums e contratos compartilhados | monorepo | P1 |
| `/packages/ui/src/*` | criar | Componentes compartilhados se o monorepo adotar pacote UI | apps/web | P2 |
| `/infra/db/schema.sql` ou equivalente | criar | Esquema inicial do banco | banco escolhido | P0 |
| `/infra/db/migrations/*` | criar | Migracoes do dominio | schema | P1 |
| `/infra/db/seeds/*` | criar | Seed minima de roles e usuarios de teste | schema | P2 |
| `/.env.example` | criar | Variaveis de ambiente documentadas | definicao de modulos | P0 |
| `/docs/api/openapi.yaml` | criar | Contrato versionado da API | endpoints definidos | P2 |
| `/tests/fixtures/reports/*` | criar | PDFs ficticios e metadados anonimizados | schema + API | P2 |
| `/tests/e2e/*` | criar | Fluxos criticos de admin e cliente | apps/web + apps/api | P2 |

## 5. Modelo de dados detalhado

### entidades

#### `users`

- `id`: uuid, pk, obrigatorio
- `name`: varchar(160), obrigatorio
- `email`: varchar(190), obrigatorio, unique
- `password_hash`: varchar(255), obrigatorio para auth propria
- `status`: enum `active | invited | suspended`, obrigatorio
- `created_at`: timestamptz, obrigatorio
- `updated_at`: timestamptz, obrigatorio

Indices:
- unique (`email`)

#### `roles`

- `id`: uuid, pk
- `code`: enum `admin | reviewer | client`
- `label`: varchar(80)

Indices:
- unique (`code`)

#### `user_roles`

- `user_id`: fk `users.id`
- `role_id`: fk `roles.id`
- pk composta (`user_id`, `role_id`)

#### `laud_documents`

- `id`: uuid, pk
- `title`: varchar(220), obrigatorio
- `job_title`: varchar(180), obrigatorio
- `cbo_code`: varchar(20), obrigatorio
- `cnae_code`: varchar(20), obrigatorio
- `state_code`: char(2), obrigatorio
- `region_code`: varchar(30), obrigatorio
- `work_activity`: text, obrigatorio
- `document_year`: smallint, obrigatorio
- `document_type`: varchar(60), obrigatorio
- `thesis_type`: varchar(80), obrigatorio
- `source_name`: varchar(180), obrigatorio
- `technical_summary`: text, obrigatorio
- `conclusion_text`: text, obrigatorio
- `quality_score`: numeric(5,2), nullable
- `quality_notes`: text, nullable
- `status`: enum `draft | pending_review | needs_complement | approved | rejected | published | archived`
- `is_sensitive`: boolean, obrigatorio, default false
- `has_personal_data`: boolean, obrigatorio, default false
- `anonymization_status`: enum `not_required | pending | sanitized | blocked`
- `published_at`: timestamptz, nullable
- `archived_at`: timestamptz, nullable
- `created_by`: fk `users.id`, obrigatorio
- `reviewed_by`: fk `users.id`, nullable
- `created_at`: timestamptz
- `updated_at`: timestamptz

Indices:
- (`status`)
- (`cbo_code`)
- (`cnae_code`)
- (`state_code`, `region_code`)
- (`document_year`)
- full-text sobre `title`, `technical_summary`, `conclusion_text`, `work_activity`

Constraints:
- `published_at` obrigatorio quando `status = published`
- `reviewed_by` obrigatorio para `approved`, `rejected`, `published`
- `status = published` proibido se `anonymization_status != sanitized`
- `status = published` proibido se `is_sensitive = true`

#### `laud_files`

- `id`: uuid, pk
- `laud_document_id`: fk `laud_documents.id`, unique
- `storage_key`: varchar(255), obrigatorio
- `original_filename`: varchar(255), obrigatorio
- `mime_type`: varchar(120), obrigatorio
- `size_bytes`: bigint, obrigatorio
- `checksum_sha256`: char(64), obrigatorio
- `ocr_status`: enum `not_started | processing | done | failed`
- `extraction_status`: enum `pending | extracted | failed`
- `malware_scan_status`: enum `pending | clean | flagged | failed`
- `created_at`: timestamptz

Indices:
- unique (`storage_key`)
- unique (`checksum_sha256`)

#### `harmful_agents`

- `id`: uuid, pk
- `code`: varchar(60), obrigatorio
- `label`: varchar(160), obrigatorio
- `category`: varchar(80), obrigatorio

Indices:
- unique (`code`)

#### `laud_document_harmful_agents`

- `laud_document_id`: fk
- `harmful_agent_id`: fk
- pk composta (`laud_document_id`, `harmful_agent_id`)

#### `search_queries`

- `id`: uuid, pk
- `user_id`: fk `users.id`, obrigatorio
- `query_text`: text, nullable
- `filters_json`: jsonb, obrigatorio
- `results_count`: integer, obrigatorio
- `latency_ms`: integer, obrigatorio
- `created_at`: timestamptz

Indices:
- (`user_id`, `created_at desc`)

#### `search_results`

- `id`: uuid, pk
- `search_query_id`: fk `search_queries.id`
- `laud_document_id`: fk `laud_documents.id`
- `rank_position`: integer, obrigatorio
- `score`: numeric(8,4), obrigatorio
- `explanation_json`: jsonb, obrigatorio

Indices:
- (`search_query_id`, `rank_position`)

#### `legal_topic_generations`

- `id`: uuid, pk
- `user_id`: fk `users.id`
- `laud_document_id`: fk `laud_documents.id`
- `input_context_json`: jsonb, obrigatorio
- `output_text`: text, obrigatorio
- `model_name`: varchar(120), obrigatorio
- `status`: enum `success | fallback | failed`
- `token_usage_input`: integer, nullable
- `token_usage_output`: integer, nullable
- `cost_minor_unit`: integer, nullable
- `created_at`: timestamptz

Indices:
- (`user_id`, `created_at desc`)
- (`laud_document_id`)

#### `audit_logs`

- `id`: uuid, pk
- `actor_user_id`: fk `users.id`, nullable para eventos sistemicos
- `entity_type`: varchar(60), obrigatorio
- `entity_id`: uuid, obrigatorio
- `action`: varchar(80), obrigatorio
- `payload_json`: jsonb, obrigatorio
- `ip_hash`: varchar(128), nullable
- `created_at`: timestamptz

Indices:
- (`entity_type`, `entity_id`, `created_at desc`)
- (`actor_user_id`, `created_at desc`)

#### `plans` e `subscriptions`

Opcional no MVP. Criar apenas se trial e limites comerciais forem confirmados.

### relacionamentos

- `users` N:N `roles`
- `users` 1:N `laud_documents` via `created_by`
- `users` 1:N `laud_documents` via `reviewed_by`
- `laud_documents` 1:1 `laud_files`
- `laud_documents` N:N `harmful_agents`
- `users` 1:N `search_queries`
- `search_queries` 1:N `search_results`
- `users` 1:N `legal_topic_generations`
- `laud_documents` 1:N `legal_topic_generations`
- `users` 1:N `audit_logs`

### enums

- `role_code`: `admin`, `reviewer`, `client`
- `laud_status`: `draft`, `pending_review`, `needs_complement`, `approved`, `rejected`, `published`, `archived`
- `anonymization_status`: `not_required`, `pending`, `sanitized`, `blocked`
- `ocr_status`: `not_started`, `processing`, `done`, `failed`
- `scan_status`: `pending`, `clean`, `flagged`, `failed`
- `generation_status`: `success`, `fallback`, `failed`

## 6. Workflow dos laudos

### estados

- `draft`
- `pending_review`
- `needs_complement`
- `approved`
- `rejected`
- `published`
- `archived`

### transicoes

- `draft -> pending_review`
  - permitida para `admin` e `reviewer`
  - requer PDF anexado e campos obrigatorios preenchidos

- `pending_review -> needs_complement`
  - permitida para `reviewer` e `admin`
  - requer motivo registrado

- `pending_review -> approved`
  - permitida para `reviewer` e `admin`
  - requer checagem editorial completa

- `pending_review -> rejected`
  - permitida para `reviewer` e `admin`
  - requer motivo registrado

- `needs_complement -> pending_review`
  - permitida para `admin` e `reviewer`
  - requer alteracao relevante salva

- `approved -> published`
  - permitida para `admin`
  - requer `anonymization_status = sanitized`
  - requer `is_sensitive = false`
  - requer arquivo com `malware_scan_status = clean`

- `published -> archived`
  - permitida para `admin`
  - requer motivo

- `rejected -> archived`
  - permitida para `admin`

### permissoes

- `client`: busca, visualizacao permitida, geracao de topicos, historico proprio
- `reviewer`: CRUD parcial, revisao, aprovacao e rejeicao
- `admin`: tudo de `reviewer` + publicacao, arquivamento, usuarios e auditoria

### validacoes

- laudo sem PDF nao pode sair de `draft`
- laudo com `has_personal_data = true` nao pode ser publicado sem saneamento
- laudo com status `published` deve ter trilha de aprovacao e auditoria
- laudo arquivado nao entra em busca publica

## 7. Contratos de API

Base path recomendada: `/api/v1`

### auth

#### `POST /api/v1/auth/login`

- Auth requerida: nao
- Role requerida: nenhuma
- Request:
```json
{
  "email": "user@example.com",
  "password": "string"
}
```
- Response `200`:
```json
{
  "user": {
    "id": "uuid",
    "name": "string",
    "roles": ["client"]
  },
  "session": {
    "expiresAt": "ISO_DATE"
  }
}
```
- Erros: `400`, `401`, `423`
- Logs/eventos: `auth.login.success`, `auth.login.failed`

#### `POST /api/v1/auth/logout`

- Auth requerida: sim
- Role requerida: autenticado
- Request: vazio
- Response `204`
- Erros: `401`
- Logs/eventos: `auth.logout`

#### `GET /api/v1/auth/me`

- Auth requerida: sim
- Role requerida: autenticado
- Response `200` com usuario e roles

### laudos admin CRUD

#### `POST /api/v1/admin/reports`

- Auth requerida: sim
- Role requerida: `admin` ou `reviewer`
- Request:
```json
{
  "title": "string",
  "jobTitle": "string",
  "cboCode": "0000-00",
  "cnaeCode": "00.00-0-00",
  "stateCode": "SP",
  "regionCode": "sudeste",
  "workActivity": "string",
  "documentYear": 2024,
  "documentType": "laudo",
  "thesisType": "insalubridade",
  "sourceName": "string",
  "technicalSummary": "string",
  "conclusionText": "string",
  "harmfulAgentIds": ["uuid"]
}
```
- Response `201`:
```json
{
  "id": "uuid",
  "status": "draft"
}
```
- Erros: `400`, `401`, `403`, `409`, `422`
- Logs/eventos: `report.created`, auditoria obrigatoria

#### `GET /api/v1/admin/reports`

- Auth requerida: sim
- Role requerida: `admin` ou `reviewer`
- Query params: `status`, `search`, `page`, `pageSize`, `cboCode`, `cnaeCode`, `stateCode`, `year`
- Response `200` com lista paginada
- Logs/eventos: `admin.report.list`

#### `GET /api/v1/admin/reports/:id`

- Auth requerida: sim
- Role requerida: `admin` ou `reviewer`
- Response `200` com detalhe completo e historico resumido
- Erros: `404`

#### `PATCH /api/v1/admin/reports/:id`

- Auth requerida: sim
- Role requerida: `admin` ou `reviewer`
- Request parcial com campos editaveis
- Response `200` com entidade atualizada
- Erros: `400`, `404`, `409`, `422`
- Logs/eventos: `report.updated`

### upload de PDF

#### `POST /api/v1/admin/reports/:id/file`

- Auth requerida: sim
- Role requerida: `admin` ou `reviewer`
- Request: `multipart/form-data`
  - `file`: PDF
- Response `201`:
```json
{
  "fileId": "uuid",
  "ocrStatus": "not_started",
  "scanStatus": "pending"
}
```
- Erros: `400`, `413`, `415`, `422`
- Logs/eventos: `report.file.uploaded`

### revisao/aprovacao

#### `POST /api/v1/admin/reports/:id/submit-review`

- Auth requerida: sim
- Role requerida: `admin` ou `reviewer`
- Request: `{ "note": "string" }`
- Response `200`: `{ "status": "pending_review" }`

#### `POST /api/v1/admin/reports/:id/approve`

- Auth requerida: sim
- Role requerida: `admin` ou `reviewer`
- Request: `{ "note": "string" }`
- Response `200`: `{ "status": "approved" }`
- Erros: `409` se pre-condicoes falharem
- Logs/eventos: `report.approved`

#### `POST /api/v1/admin/reports/:id/reject`

- Auth requerida: sim
- Role requerida: `admin` ou `reviewer`
- Request: `{ "reason": "string" }`
- Response `200`: `{ "status": "rejected" }`

#### `POST /api/v1/admin/reports/:id/request-complement`

- Auth requerida: sim
- Role requerida: `admin` ou `reviewer`
- Request: `{ "reason": "string" }`
- Response `200`: `{ "status": "needs_complement" }`

### publicacao

#### `POST /api/v1/admin/reports/:id/publish`

- Auth requerida: sim
- Role requerida: `admin`
- Request:
```json
{
  "note": "string"
}
```
- Response `200`:
```json
{
  "status": "published",
  "publishedAt": "ISO_DATE"
}
```
- Erros: `403`, `409`, `422`
- Logs/eventos: `report.published`

### busca

#### `POST /api/v1/search`

- Auth requerida: sim
- Role requerida: `client`, `reviewer` ou `admin`
- Request:
```json
{
  "query": "exposicao a ruido ocupacional em frigorifico",
  "filters": {
    "cnaeCodes": ["10.11-2-01"],
    "cboCodes": ["8485-05"],
    "stateCodes": ["RS"],
    "years": [2021, 2022, 2023],
    "harmfulAgentIds": ["uuid"],
    "documentTypes": ["laudo"],
    "thesisTypes": ["insalubridade"]
  },
  "page": 1,
  "pageSize": 10
}
```
- Response `200`:
```json
{
  "items": [
    {
      "reportId": "uuid",
      "title": "string",
      "score": 0.91,
      "explanation": {
        "matchedFields": ["technicalSummary", "harmfulAgents"],
        "summary": "Coincidencia em agente nocivo e atividade."
      }
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 10,
    "total": 1
  }
}
```
- Erros: `400`, `401`, `429`
- Logs/eventos: `search.executed`, metrica de `zero_results`

### filtros

#### `GET /api/v1/search/filters`

- Auth requerida: sim
- Role requerida: autenticado
- Response `200` com agregados disponiveis para CBO, CNAE, anos, estados, tipos e agentes

### visualizacao/download

#### `GET /api/v1/reports/:id`

- Auth requerida: sim
- Role requerida: autenticado
- Regra: cliente so acessa `published`
- Response `200` com metadados publicos/permitidos
- Erros: `403`, `404`
- Logs/eventos: `report.viewed`

#### `GET /api/v1/reports/:id/download`

- Auth requerida: sim
- Role requerida: autenticado
- Response `302` ou `200` com URL assinada
- Erros: `403`, `404`, `410`
- Logs/eventos: `report.download.requested`

### geracao de topicos juridicos

#### `POST /api/v1/reports/:id/legal-topics`

- Auth requerida: sim
- Role requerida: autenticado
- Request:
```json
{
  "objective": "Gerar topicos iniciais para peticao trabalhista"
}
```
- Response `200`:
```json
{
  "status": "success",
  "content": "string",
  "disclaimer": "Material assistivo sujeito a revisao juridica humana."
}
```
- Erros: `400`, `403`, `404`, `429`, `502`
- Logs/eventos: `legal_topics.generated`, `agent.fallback.used`

### historico

#### `GET /api/v1/me/search-history`

- Auth requerida: sim
- Role requerida: autenticado
- Response `200` com ultimas consultas e resultados resumidos

### agente IA

#### `POST /api/v1/internal/agent/search-assist`

- Auth requerida: sim
- Role requerida: `admin` ou token de servico
- Uso: endpoint interno para orquestracao controlada
- Request inclui `reportIds`, `query`, `mode`
- Response inclui sugestoes de explicacao ou reranking
- Logs/eventos: `agent.search_assist.called`

### healthcheck

#### `GET /api/v1/health`

- Auth requerida: nao
- Response `200`:
```json
{
  "status": "ok"
}
```

## 8. Frontend

### rotas

- `/`
  - landing institucional e trial
- `/login`
  - autenticacao
- `/search`
  - busca principal do cliente
- `/reports/:id`
  - visualizacao do laudo
- `/admin/reports`
  - lista de laudos
- `/admin/reports/new`
  - cadastro
- `/admin/reports/:id`
  - revisao/edicao/publicacao
- `/admin/audit`
  - auditoria administrativa

### paginas

- Landing com proposta de valor, confianca institucional e CTA de trial/login
- Busca do cliente com campo principal, filtros, cards e empty state
- Detalhe do laudo com resumo tecnico, conclusao e acesso ao arquivo
- Admin listando fila editorial e status
- Formulario admin em secoes: metadados, agentes, qualidade, LGPD, arquivo, historico

### componentes

- `SearchBar`
- `SearchFiltersPanel`
- `SearchResultCard`
- `ReportMetadataPanel`
- `ReportPdfActions`
- `AdminStatusBadge`
- `ReviewDecisionDialog`
- `LegalTopicPanel`
- `AuditLogTable`
- `EmptyState`
- `ErrorState`

### estados

- loading inicial
- loading parcial por filtro
- empty state sem resultados
- erro de rede
- erro de permissao
- blocked state para documento restrito

### formularios

- formulario de login
- formulario de cadastro/edicao de laudo
- formulario de decisao de revisao
- formulario de filtros estruturados

### validacoes

- frontend valida obrigatoriedade, formatos de CNAE/CBO, ano e tipo de arquivo
- backend revalida tudo
- publish button bloqueado visualmente se LGPD/sanitizacao nao estiverem OK

### responsividade

- Desktop: busca com filtros laterais e grid de resultados
- Tablet: filtros em drawer
- Mobile: fluxo linear, cards compactos e CTA fixo para filtros

### acessibilidade

- hierarquia semantica de headings
- foco visivel
- contraste minimo AA
- tabela admin com navegacao por teclado
- labels e mensagens de erro associadas aos campos

## 9. Design system SimilarIA

### tokens

Definir no tema:

- `--color-primary-bordeaux`: bordo primario
- `--color-primary-bordeaux-2`: bordo secundario
- `--color-surface-warm-beige`: bege quente
- `--color-surface-cream`: creme claro
- `--color-ink-charcoal`: carvao escuro
- `--color-accent-soft-gold`: dourado suave
- `--color-border-muted`: bege acinzentado
- `--color-success-deep`: verde discreto institucional
- `--color-danger-wine`: vinho escuro para alertas

Tipografia recomendada:
- titulos: serif elegante ou serif contemporanea
- interface: sans moderna de alta legibilidade

### componentes base

- botao primario bordo
- botao secundario contornado
- input com borda discreta e foco dourado suave
- badge de status editorial
- card de resultado com score, tags e justificativa
- tabela admin com colunas fixas de status e acoes
- drawer de filtros mobile

### padroes de cards, botoes, filtros, tabelas e formularios

- cards com densidade informacional alta, sem ilustracoes decorativas
- botoes com rotulos juridico-funcionais: `Publicar`, `Solicitar complementacao`, `Gerar topicos`
- filtros agrupados por classificacao ocupacional, localizacao e tese
- tabelas admin com ordenacao e chips de status
- formularios divididos por secoes, com ajuda contextual curta

### regras para evitar aparencia generica de IA

- nao usar layout centralizado estilo chat como experiencia principal
- nao destacar o agente como protagonista visual
- nao usar copy futurista, jargoes de IA ou placeholders vazios demais
- priorizar sinais de confianca: status editorial, origem, ano, metadados, auditoria

## 10. Agente/IA

### responsabilidades

- gerar topicos juridicos iniciais a partir de laudo selecionado
- opcionalmente apoiar explicacao de similaridade em etapa posterior
- nunca publicar documento, aprovar laudo ou decidir elegibilidade sozinho

### payload de entrada

```json
{
  "report": {
    "id": "uuid",
    "title": "string",
    "technicalSummary": "string",
    "conclusionText": "string",
    "harmfulAgents": ["string"],
    "thesisType": "string"
  },
  "objective": "string",
  "requestId": "uuid"
}
```

### payload de saida

```json
{
  "content": "string",
  "citations": [
    {
      "field": "technicalSummary",
      "excerpt": "string"
    }
  ],
  "warnings": ["string"]
}
```

### guardrails

- limitar contexto a dados do laudo e metadados permitidos
- remover dados pessoais antes da chamada
- aplicar instrucoes de nao inventar fato nem garantir tese
- bloquear prompt injection vindo de texto extraido do PDF
- exigir disclaimer no retorno para usuario final

### fallback

- se o agente falhar, retornar modelo de topicos baseado em template estruturado do backend
- registrar `status = fallback`

### logs

- request id
- model name
- latencia
- status
- custo
- motivo de fallback

### limites

- rate limit por usuario
- limite de tamanho de contexto
- cooldown opcional por documento para evitar custo excessivo

### proibicao de resposta juridica como garantia

- o agente nao deve afirmar conclusao juridica definitiva
- toda resposta deve ser apresentada como apoio redacional e analitico, sujeito a revisao humana

## 11. Seguranca, LGPD e auditoria

- autenticacao obrigatoria para qualquer busca detalhada, download e geracao
- autorizacao por role no backend, nao apenas no frontend
- validacao de payload em todos os endpoints mutaveis
- sanitizacao de inputs textuais contra XSS e persistencia indevida
- rate limit para login, busca e geracao de topicos
- upload restrito a PDF, com limite de tamanho configuravel e rejeicao de mime type incorreto
- varredura basica do arquivo antes de disponibilizacao
- PII oculta ou bloqueada antes de publicacao
- logs sem conteudo sensivel completo; preferir hashes e IDs
- auditoria obrigatoria para criar, editar, aprovar, rejeitar, publicar, arquivar, baixar PDF e gerar topicos

## 12. Observabilidade

- logs estruturados por request no backend
- metricas:
  - latencia de busca
  - latencia de upload
  - taxa de busca sem resultado
  - taxa de falha de OCR
  - taxa de fallback do agente
  - custo por geracao
- eventos de produto:
  - `search.executed`
  - `search.zero_results`
  - `report.opened`
  - `report.downloaded`
  - `legal_topics.generated`
- readiness/healthcheck
- dashboard minimo com fila editorial e gargalos por status

## 13. Testes

### unit

- regras de transicao de status
- validadores de payload
- normalizacao de filtros e busca
- guardrails do agente

### integration

- auth e autorizacao por role
- CRUD de laudos
- upload de PDF e metadados
- publicacao bloqueada por LGPD
- busca retornando apenas `published`

### e2e

- admin cria laudo, envia para revisao, aprova e publica
- cliente pesquisa, abre laudo e gera topicos
- revisor tenta publicar e recebe `403`

### mocks

- mock do provedor de IA
- mock do storage assinado
- mock de OCR/scan quando esses servicos forem externos

### fixtures

- PDFs anonimizados ficticios
- seeds de roles e usuarios
- seeds de agentes nocivos
- fixtures de laudos em todos os status

### comandos

Como o repo ainda nao possui ferramentas reais, os comandos abaixo sao placeholders a serem implementados junto da estrutura:

- `npm run dev:web`
- `npm run dev:api`
- `npm run lint`
- `npm run test`
- `npm run test:api`
- `npm run test:e2e`
- `npm run db:migrate`
- `npm run db:seed`

## 14. Migracoes/seed/fixtures

- migracao inicial de `users`, `roles`, `user_roles`
- migracao inicial de `laud_documents`, `laud_files`, `harmful_agents`, `laud_document_harmful_agents`
- migracao de `search_queries`, `search_results`
- migracao de `legal_topic_generations`
- migracao de `audit_logs`
- seed de roles
- seed de usuario admin e reviewer de desenvolvimento
- fixtures de laudos com exemplos de:
  - publicado
  - pendente de revisao
  - bloqueado por PII
  - rejeitado

## 15. Plano de execucao em etapas

### Step 1: estrutura/base

- criar monorepo, manifests, env example e scripts base
- criar `apps/web`, `apps/api`, `packages/domain`
- configurar lint, formatacao e testes base

### Step 2: backend dominio laudos

- criar schema inicial
- implementar `reports`, `files`, `review`, `audit`
- registrar enums e regras de transicao

### Step 3: auth/roles

- implementar login, sessao e middleware de role
- seed de roles e usuarios iniciais

### Step 4: admin laudos

- construir lista admin, formulario e tela de revisao
- integrar upload e workflow editorial

### Step 5: busca

- implementar indices textuais
- criar endpoint de busca e filtros
- construir tela do cliente com cards explicados

### Step 6: agente/API

- implementar modulo `agent`
- integrar endpoint de geracao de topicos
- adicionar fallback, logs e limites

### Step 7: frontend cliente

- finalizar detalhe de laudo, historico e download
- validar permissoes cliente/reviewer/admin

### Step 8: UX/polimento visual

- aplicar tokens SimilarIA
- revisar densidade, acessibilidade e responsividade
- remover qualquer resquicio de estetica generica de IA

### Step 9: testes/observabilidade

- completar suites unit, integration e e2e
- adicionar metricas, dashboards minimos e healthcheck

## 16. Criterios de aceite refinados

- A estrutura inicial do repositorio permite subir frontend e backend separadamente.
- O backend controla todo o fluxo operacional de laudos sem n8n.
- O workflow editorial impede publicacao fora das regras de LGPD e revisao.
- O cliente so encontra e acessa laudos `published`.
- A busca combina texto livre e filtros estruturados.
- A resposta de busca inclui explicacao resumida de similaridade.
- A geracao de topicos funciona por API controlada, com logs e fallback.
- A UI aplica tokens e componentes coerentes com software juridico premium.
- Auditoria e logs cobrem acoes administrativas e acessos sensiveis.

## 17. Definition of Done

- `Spec.md` aprovado como base de implementacao.
- Estrutura inicial criada conforme caminhos prioritarios P0/P1.
- Contratos de API versionados e compartilhados com frontend.
- Schema do banco e migracoes iniciais aplicados em ambiente local.
- Fluxo completo admin -> revisao -> publicacao -> busca -> visualizacao -> topicos demonstrado em ambiente de desenvolvimento.
- Testes criticos de auth, workflow, busca e publicacao passando.
- Observabilidade minima ativa.
- Nenhuma funcionalidade core depende de n8n para operar.
