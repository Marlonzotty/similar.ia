# Tasks - CRM do escritorio

Ordem de execucao da spec `specs/001-crm-escritorio/spec.md`. Status: concluidas
neste PR, exceto as marcadas como futuras.

## Fundacao

- [x] T1. Tipos e enums `Crm*` em `packages/domain/src/index.ts`
      (leads, clientes, processos, documentos, mensagens, posts, prompts, playbook)
- [x] T2. Store em memoria com sementes em `apps/api/src/modules/crm/store.ts`
- [x] T3. Schemas zod create/update em `apps/api/src/modules/crm/schemas.ts`

## API

- [x] T4. CRUD generico + registro das 8 colecoes em `apps/api/src/modules/crm/routes.ts`
- [x] T5. Registro das rotas em `apps/api/src/app.ts`
- [x] T6. Reset do store no `resetTestState` (`apps/api/src/test/test-helpers.ts`)

## Web

- [x] T7. Funcoes `listCrmItems`/`createCrmItem`/`updateCrmItem` no api-client
- [x] T8. Pagina `/crm` com abas, tabela e formulario por secao
- [x] T9. Link "CRM" na navegacao do AppShell (admin/reviewer)

## Dados e docs

- [x] T10. Tabelas `crm_*` em `infra/db/schema.sql`
- [x] T11. Doc do modulo em `docs/CRM_ESCRITORIO.md`
- [x] T12. Spec Kit: spec.md, plan.md, tasks.md em `specs/001-crm-escritorio/`

## Testes e validacao

- [x] T13. Testes de integracao do CRM (CRUD, 403 para client, sementes, 404)
- [x] T14. Typecheck dos 3 workspaces + `next build`
- [x] T15. Integracao 6/6 com Postgres embutido; schema aplica limpo

## Futuras (fora deste PR)

- [ ] T16. Persistencia real nas tabelas `crm_*`
- [ ] T17. Kanban por status e calendario de posts
- [ ] T18. Upload de documentos via modules/files
- [ ] T19. Botao copiar modelo de mensagem
