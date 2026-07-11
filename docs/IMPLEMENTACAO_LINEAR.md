# SimilarIA - Execucao Linear

Este documento quebra a implementacao em partes pequenas e testaveis, com uma ordem fixa para evitar retrabalho e para permitir validacao incremental.

## Regras de uso

- Executar uma parte por vez.
- Validar a parte atual antes de seguir.
- So avancar para a proxima parte quando os criterios da atual estiverem atendidos.
- Se uma parte exigir ajuste, corrigir antes de acumular novas camadas.

## Parte 1 - Fundacao do projeto

Status atual: `concluida`

Objetivo:
- Criar a base do monorepo.
- Separar `apps/web`, `apps/api` e `packages/domain`.
- Definir scripts, env, tokens visuais iniciais e schema base.

Entregas:
- `package.json` raiz com workspaces e scripts.
- `apps/web` com estrutura App Router inicial.
- `apps/api` com servidor HTTP inicial e `healthcheck`.
- `packages/domain` com enums e tipos compartilhados.
- `infra/db/schema.sql` com entidades principais.

Como validar:
1. Confirmar que a estrutura de pastas existe.
2. Revisar se os scripts cobrem `dev:web`, `dev:api`, `lint`, `test`, `db:migrate`, `db:seed`.
3. Revisar se o schema contempla usuarios, papeis, laudos, arquivos, busca, geracoes e auditoria.

Observacoes:
- Esta parte foi entregue com estrutura, placeholders de UI, servidor inicial e schema base.
- A instalacao de dependencias e a execucao local ficaram propositalmente para sua validacao linear.

## Parte 2 - Dominio de laudos no backend

Status atual: `implementada, aguardando validacao`

Objetivo:
- Implementar entidades, validacoes e regras de transicao de status.
- Criar endpoints iniciais de CRUD de laudos.

Entregas:
- Modulo `reports`.
- Modulo `review`.
- Regras de workflow centralizadas.
- Auditoria de criacao e edicao.

Como validar:
1. Criar laudo em `draft`.
2. Atualizar metadados.
3. Tentar transicoes invalidas e confirmar bloqueio.

Observacoes:
- A persistencia desta fase esta em memoria para acelerar a validacao do dominio antes da camada real de banco.
- Os endpoints de revisao usam headers `x-user-id`, `x-user-name` e `x-user-role` para simular ator ate a Parte 3 de autenticacao.
- Auditoria minima pode ser inspecionada em `GET /api/v1/admin/audit`.

## Parte 3 - Auth e roles

Status atual: `implementada, aguardando validacao`

Objetivo:
- Implementar login, sessao e autorizacao por papel.

Entregas:
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me`
- Middleware de autenticacao e `require-role`

Como validar:
1. Login com usuario seed.
2. Revisor acessa area de revisao.
3. Cliente recebe bloqueio em endpoint admin.

Observacoes:
- A sessao atual usa store em memoria com cookie HTTP-only e tambem aceita `Authorization: Bearer <token>` para facilitar teste manual.
- Usuarios seed:
  - `admin@similiaria.local` / `admin123`
  - `reviewer@similiaria.local` / `reviewer123`
  - `client@similiaria.local` / `client123`

## Parte 4 - Admin de laudos

Status atual: `implementada, aguardando validacao`

Objetivo:
- Construir interface administrativa e integrar o workflow editorial.

Entregas:
- Lista admin.
- Cadastro de laudo.
- Tela de revisao.
- Upload de PDF.

Como validar:
1. Criar laudo via UI.
2. Anexar PDF.
3. Enviar para revisao.

Observacoes:
- A UI admin agora cobre `/login`, `/admin/reports`, `/admin/reports/new` e `/admin/reports/:id`.
- O upload atual e validado pelo seletor de arquivo no frontend e registra metadados do PDF no backend em memoria.
- O reviewer pode criar, editar, anexar PDF, enviar para revisao, aprovar, rejeitar e solicitar complementacao.
- A publicacao foi exposta na tela de revisao apenas para `admin`, conforme o Spec.

## Parte 5 - Busca do cliente

Status atual: `implementada, aguardando validacao`

Objetivo:
- Entregar busca textual com filtros estruturados e explicacao resumida.

Entregas:
- `POST /api/v1/search`
- `GET /api/v1/search/filters`
- Tela `/search`
- Cards de resultados

Como validar:
1. Buscar por texto livre.
2. Aplicar filtros combinados.
3. Confirmar que apenas `published` aparece para cliente.

Observacoes:
- O backend agora expoe `POST /api/v1/search` e `GET /api/v1/search/filters` com filtragem por role: `client` so consulta laudos `published`, enquanto perfis internos podem ver toda a base seed.
- A tela `/search` foi integrada com sessao real, filtros combinaveis e cards com score, metadados e explicacao resumida dos campos coincidentes.
- `GET /api/v1/reports/:id` passou a exigir autenticacao e bloqueia clientes em laudos fora de `published`, alinhando a validacao desta etapa com a proxima.

## Parte 6 - Visualizacao de laudo

Status atual: `implementada, aguardando validacao`

Objetivo:
- Entregar detalhe do laudo e acesso controlado ao PDF.

Entregas:
- `GET /api/v1/reports/:id`
- `GET /api/v1/reports/:id/download`
- Tela `/reports/:id`

Como validar:
1. Abrir metadados.
2. Solicitar download.
3. Confirmar bloqueio para documento nao permitido.

Observacoes:
- O backend agora retorna detalhe saneado em `GET /api/v1/reports/:id`, registra `report.viewed` na auditoria e aplica bloqueio de acesso para `client` fora de laudos `published`.
- `GET /api/v1/reports/:id/download` valida autenticacao, permissao por role e disponibilidade do arquivo, registrando `report.download.requested`.
- A tela `apps/web/src/app/reports/[id]/page.tsx` foi conectada aos resultados de busca com CTA `Abrir laudo`.

## Parte 7 - Agente juridico assistivo

Status atual: `implementada, aguardando validacao`

Objetivo:
- Gerar topicos juridicos com fallback controlado.
- Manter a geracao ancorada apenas nos campos permitidos do laudo.

Entregas:
- `POST /api/v1/reports/:id/legal-topics`
- Modulo `agent`
- Logs de custo, latencia e fallback
- `rate limit` simples por usuario autenticado

Como validar:
1. Autenticar como `client`, `reviewer` ou `admin` e chamar `POST /api/v1/reports/:id/legal-topics` com `objective` entre 10 e 600 caracteres.
2. Confirmar retorno `200` com `status`, `content`, `disclaimer`, `citations` e `warnings`.
3. Validar que `client` so consegue gerar topicos para laudos `published`.
4. Simular falha do provedor com `AI_PROVIDER_FORCE_FAILURE=true` ou `SIMULATE_PROVIDER_FAILURE` no `objective`.
5. Confirmar retorno `200` com `status: fallback` e registro de `legal_topics.generated` e `agent.fallback.used`.
6. Exceder 5 requisicoes por minuto com o mesmo usuario e confirmar `429`.

Observacoes:
- O endpoint `POST /api/v1/reports/:id/legal-topics` foi implementado dentro do fluxo autenticado de `reports`, com `rate limit` simples em memoria por usuario.
- O payload atual exige `objective` obrigatorio e saneado antes da geracao.
- O modulo `apps/api/src/modules/agent` registra custo estimado, latencia, modelo e motivo de fallback via logger e auditoria.
- Em caso de falha do provedor, o comportamento implementado segue fallback controlado com resposta `200`, em vez de propagar erro `502`.
- Para simular falha do provedor, use `AI_PROVIDER_FORCE_FAILURE=true` no ambiente ou envie `SIMULATE_PROVIDER_FAILURE` no texto de `objective`.

## Parte 8 - Polimento visual e UX

Status atual: `implementada, aguardando validacao`

Objetivo:
- Aplicar a identidade SimilarIA e fechar responsividade/acessibilidade.

Entregas:
- Tokens finais de marca.
- Estados de loading, erro e empty state.
- Ajustes mobile, tablet e desktop.

Como validar:
1. Conferir contraste e foco.
2. Testar navegação por teclado.
3. Revisar densidade visual e consistencia.

Observacoes:
- Os tokens globais foram alinhados ao guia da marca com bordô `#5A1E2D`, bordô secundario `#8C3B52`, bege `#DBC7BC`, creme `#F6F1EC`, carvao `#2B2528` e dourado `#D4B48C`.
- A shell principal recebeu `skip link`, foco visivel consistente, microinteracoes discretas e melhor navegacao por teclado.
- As telas de busca, fila editorial e detalhe do laudo agora usam estados dedicados de loading, erro e empty state, com melhor resposta em mobile e tablet.

## Parte 9 - Testes e observabilidade

Status atual: `implementada, aguardando validacao`

Objetivo:
- Cobrir os fluxos criticos e instrumentar o backend.

Entregas:
- Testes unitarios, integracao e e2e.
- Logs estruturados.
- Metricas e health/readiness.

Como validar:
1. Executar suites de teste.
2. Conferir auditoria nos fluxos sensiveis.
3. Confirmar healthcheck e eventos principais.

Observacoes:
- A API agora expõe `GET /api/v1/health`, `GET /api/v1/readiness` e `GET /api/v1/metrics`.
- Foi adicionada instrumentacao com logs estruturados por request, contadores para auth, busca e fallback do agente, alem de amostras de latencia HTTP em memoria.
- As suites automatizadas cobrem regra de publicacao, auth/busca por role e o fluxo admin -> upload -> revisao -> aprovacao -> publicacao -> busca -> abertura do laudo.
