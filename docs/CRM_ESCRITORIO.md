# CRM do escritorio

Modulo criado a partir do video de referencia enviado pela equipe, que mostra o CRM
em Notion compartilhado com o escritorio. Cada aba do Notion virou uma secao do
modulo:

| Secao (aba do video) | Rota da API | O que guarda |
| --- | --- | --- |
| CRM | `GET/POST/PATCH /api/v1/crm/leads` | Pipeline de leads: nome, 1o contato, telefone, area, OBS, origem, ultimo contato, estagio de follow-up e valor passado. |
| CLIENTES | `/api/v1/crm/clients` | Clientes do escritorio: status (aguardando/cobrar documentacao, ativo, encerrado), area, valor, forma de pagamento, telefone e OBS. |
| Processos em andamento | `/api/v1/crm/processes` | Cliente, tribunal, numero do processo, data do ajuizamento, fase processual, prazo para manifestacao e status (em andamento, concluido, fase recursal). |
| Documentos do cliente | `/api/v1/crm/documents` | Documentos guardados por cliente, com link do arquivo e observacao. |
| Mensagens de follow-up / WhatsApp | `/api/v1/crm/message-templates` | Modelos de mensagens por categoria: follow_up, primeiro_contato, pos_reuniao, whatsapp_objecao, captacao, remarketing. Nasce com os modelos do video. |
| Redes sociais | `/api/v1/crm/social-posts` | Planejamento de Instagram/TikTok e Facebook: titulo, tema central, data da postagem, status (nao iniciada, a postar, publicado), legenda, link de inspiracao e formato (post, reels, reels lo-fi, stories). |
| Prompts | `/api/v1/crm/prompts` | Prompts prontos para IA (legendas, posts, ideias). |
| ESCRITORIO INTELIGENTE | `/api/v1/crm/playbook` | Etapas do playbook do escritorio: primeiro contato, primeira reuniao, prospeccao, pos contratacao, acompanhamento, audiencia/instrucao, sentenca/encerramento, pos venda, captacao e remarketing. Nasce com as 10 etapas do video. |

## Permissoes

- Leitura (`GET`): qualquer perfil autenticado (admin, reviewer, client).
- Escrita (`POST`, `PATCH`): admin e reviewer.

## Estrutura

- Tipos compartilhados: `packages/domain/src/index.ts` (tipos `Crm*`).
- API: `apps/api/src/modules/crm/` (`store.ts` em memoria, `schemas.ts` com zod,
  `routes.ts` com CRUD generico, `crm.integration.test.ts`).
- Web: `apps/web/src/app/crm` + `apps/web/src/features/crm/crm-screen.tsx`,
  com abas por secao, tabela de registros e formulario de novo registro.
- Banco: tabelas `crm_*` em `infra/db/schema.sql`.

## Proximos passos possiveis

- Persistir as colecoes nas tabelas `crm_*` (hoje o store e em memoria, como os
  demais modulos do MVP).
- Views de quadro e calendario para redes sociais (o video mostra Tabela,
  Quadro e Calendario no Notion).
