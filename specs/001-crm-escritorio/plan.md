# Plan - CRM do escritorio

Plano tecnico da spec `specs/001-crm-escritorio/spec.md`, sobre a base existente
do monorepo (apps/web, apps/api, packages/domain).

## 1. Decisoes

| Decisao | Motivo | Evidencia |
| --- | --- | --- |
| Modulo novo `apps/api/src/modules/crm` | Isola a feature sem tocar o fluxo de laudos | Estrutura modular existente (reports, credits, audit) |
| Store em memoria | Demais modulos do MVP usam o mesmo padrao | `modules/audit/store.ts` |
| CRUD generico por colecao | 8 colecoes com o mesmo shape de operacao | Video: todas as abas sao tabelas com "Nova" |
| Tipos compartilhados `Crm*` em packages/domain | Front e API consomem os mesmos enums | `packages/domain/src/index.ts` |
| Tabelas `crm_*` no schema.sql | Banco relacional ja e a camada de persistencia do repo | `infra/db/schema.sql` |
| Pagina unica `/crm` com abas | Video navega por abas; uma pagina evita 8 rotas | Sidebar do Notion no video |
| Formulario e tabela dirigidos por config | 8 secoes com campos diferentes, mesma interacao | `features/crm/crm-screen.tsx` |
| Sementes de mensagens e playbook | O valor do CRM do video esta nos modelos prontos | Transcricao do video |
| Permissao: leitura para todos os perfis, escrita admin/reviewer | CRM e ferramenta da equipe do escritorio | `app.requireRole` em `modules/auth/plugin.ts` |

## 2. Estrutura entregue

```text
packages/domain/src/index.ts        # tipos e enums Crm*
apps/api/src/modules/crm/
  store.ts                          # colecoes em memoria + sementes + resetCrmStore
  schemas.ts                        # schemas zod (create/update) por colecao
  routes.ts                         # registerCrud generico + 8 registros
  crm.integration.test.ts           # 4 testes (CRUD, permissao, sementes, 404)
apps/web/src/app/crm/page.tsx       # rota /crm
apps/web/src/features/crm/crm-screen.tsx  # abas, tabela, formulario
apps/web/src/lib/api-client.ts      # listCrmItems, createCrmItem, updateCrmItem
apps/web/src/components/layout/app-shell.tsx  # link "CRM" na navegacao
infra/db/schema.sql                 # tabelas crm_*
docs/CRM_ESCRITORIO.md              # doc do modulo
```

## 3. Rotas

- `/api/v1/crm/leads`
- `/api/v1/crm/clients`
- `/api/v1/crm/processes`
- `/api/v1/crm/documents`
- `/api/v1/crm/message-templates`
- `/api/v1/crm/social-posts`
- `/api/v1/crm/prompts`
- `/api/v1/crm/playbook`

Cada uma com `GET` (lista), `POST` (cria, 201) e `PATCH /:id` (atualiza, 404 se
inexistente). Erros de validacao seguem o error handler global (400 + issues).

## 4. Validacao executada

- `tsc --noEmit` em apps/api, apps/web e packages/domain: OK.
- `next build` (apps/web): OK, rota `/crm` gerada.
- Testes de integracao (com Postgres embutido local): 6/6, incluindo os 4 novos
  do CRM.
- `schema.sql` + `ingestion.sql` aplicam limpos num banco vazio.

Falhas pre-existentes, nao relacionadas: 1 unit test de reports ja falha na
main; testes de auth exigem Postgres; `next lint` sem configuracao no repo.

## 5. Proximas etapas (fora deste PR)

1. Persistir as colecoes nas tabelas `crm_*` (repository pattern de credits).
2. Views de quadro (kanban por status) e calendario para redes sociais.
3. Upload real de documentos integrando `modules/files`.
4. Copiar modelo de mensagem com um clique (clipboard) na pagina /crm.
