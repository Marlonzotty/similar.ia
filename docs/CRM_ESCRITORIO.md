# CRM do escritorio (escritorio virtual)

Modulo criado a partir do video de referencia enviado pela equipe, que mostra o CRM
em Notion compartilhado com o escritorio. Cada aba do Notion virou uma secao do
modulo, e o conjunto funciona como o escritorio virtual dentro do login: o mesmo
acesso usado para pesquisar e comprar laudos abre o CRM completo.

| Secao (aba do video) | Rota da API | O que guarda |
| --- | --- | --- |
| CRM | `GET/POST/PATCH /api/v1/crm/leads` | Pipeline de leads: nome, 1o contato, telefone, area, OBS, origem, ultimo contato, estagio de follow-up e valor passado. |
| CLIENTES | `/api/v1/crm/clients` | Clientes do escritorio: status (aguardando/cobrar documentacao, ativo, encerrado), area, valor, forma de pagamento, telefone e OBS. |
| Processos em andamento | `/api/v1/crm/processes` | Cliente, tribunal, numero do processo, data do ajuizamento, fase processual, prazo para manifestacao e status (em andamento, concluido, fase recursal). |
| Documentos do cliente | `/api/v1/crm/documents` | Documentos guardados por cliente, com arquivo no object storage (R2) e observacao. Upload: `POST /api/v1/crm/documents/:id/file`. Download: `GET /api/v1/crm/documents/:id/file`. |
| Mensagens de follow-up / WhatsApp | `/api/v1/crm/message-templates` | Modelos de mensagens por categoria: follow_up, primeiro_contato, pos_reuniao, whatsapp_objecao, captacao, remarketing. Cada login nasce com os modelos do video. |
| Redes sociais | `/api/v1/crm/social-posts` | Planejamento de Instagram/TikTok e Facebook: titulo, tema central, data da postagem, status, legenda, link de inspiracao e formato. |
| Prompts | `/api/v1/crm/prompts` | Prompts prontos para IA (legendas, posts, ideias). |
| ESCRITORIO INTELIGENTE | `/api/v1/crm/playbook` | Etapas do playbook do escritorio: primeiro contato, primeira reuniao, prospeccao, pos contratacao, acompanhamento, audiencia/instrucao, sentenca/encerramento, pos venda, captacao e remarketing. Cada login nasce com as 10 etapas do video. |

## Permissoes e isolamento

- O CRM inteiro fica **dentro do login**: qualquer usuario autenticado (admin,
  reviewer ou client) tem o proprio CRM completo.
- Cada registro pertence a um login (`owner_user_id`). Nenhuma rota lista,
  cria ou altera registro de outro login: leitura e escrita filtram pelo dono,
  e atualizar ou baixar arquivo de outro usuario retorna 404.
- Os modelos de mensagens e as etapas do playbook nascem semeados por login:
  cada usuario recebe a propria copia e pode edita-la sem afetar ninguem.
- Arquivos de documentos ficam em object storage privado (R2), servidos apenas
  por streaming autenticado pela API. A aplicacao nao emite URL publica. A
  configuracao do bucket tambem deve bloquear todo acesso publico.

## Persistencia

- `CRM_STORE=database` (producao): colecoes persistidas nas tabelas `crm_*`.
- `CRM_STORE=memory` (desenvolvimento/testes): colecoes em memoria, perdidas no restart.
- Schema em `infra/db/crm.sql` (coluna `owner_user_id` em todas as tabelas `crm_*`).

## Estrutura

- Tipos compartilhados: `packages/domain/src/index.ts` (tipos `Crm*`).
- API: `apps/api/src/modules/crm/` (`store.ts` fachada + memoria, `repository.ts`
  Postgres, `seeds.ts` sementes do video, `schemas.ts` zod, `routes.ts` rotas,
  `crm.integration.test.ts` testes de isolamento e fluxo).
- Web: `apps/web/src/app/crm` + `apps/web/src/features/crm/crm-screen.tsx`,
  com abas por secao; o link "CRM" aparece no menu para qualquer usuario logado.
- Object storage: `apps/api/src/modules/files/object-storage.ts` (`putCrmObject`,
  `getCrmObjectStream`); variaveis `CRM_STORAGE_*` no `.env.example`.

## Proximos passos possiveis

- Views de quadro e calendario para redes sociais (o video mostra Tabela,
  Quadro e Calendario no Notion).
- Espaco compartilhado por escritorio (varios logins vendo o mesmo CRM), se um
  dia fizer sentido: exigiria uma tabela de equipe/workspaces.

## Jornada no app

A partir da busca de laudos, o mesmo login abre o CRM. As oito secoes tem
criacao e edicao. Um lead pode preencher um novo cadastro de cliente; o
cadastro preenche um novo processo ou documento; encerrar um processo abre
um atalho para consultar o pos-venda no Escritório Inteligente. Os cadastros
sao confirmados manualmente e esses atalhos preenchem campos, sem vinculos
automaticos entre os registros. O playbook e os modelos orientam contatos,
indicacoes e remarketing, sem enviar mensagens, publicar conteudo ou executar
prompts em um modelo.

## Ativacao e retorno

1. Fazer backup do Postgres e confirmar restauracao em staging. Com o CRM
   desligado, executar `npm run db:migrate` (migra os laudos e o CRM em uma
   transacao). A migracao nao adota tabelas legadas sem dono. Se encontrar
   dados legados, parar e decidir um destino fora deste roteiro: nao atribuir
   dados a contas por nome.
2. Validar um bucket R2 dedicado e privado, acesso de servico limitado ao
   bucket do CRM, sem dominio publico/R2.dev e com HTTPS. Em staging, testar
   com duas contas ficticias, inclusive reentrada, acesso negado entre contas,
   upload e download, restauracao e o fluxo existente de laudos/creditos. O
   servico precisa de PUT/GET e DELETE para limpar anexos concorrentes que nao
   foram vinculados. Auditar/limpar objetos sem referencia se houver falha de
   banco durante a gravacao; nao remover chaves referenciadas.
3. So depois da revisao e da aprovacao do rollout, em producao configurar
   `CRM_ENABLED=true`, `CRM_STORE=database`, `CRM_STORAGE_*` na API, e reconstruir
   a web com `NEXT_PUBLIC_CRM_ENABLED=true`. Sem opt-in, a API nao registra as
   rotas e o acesso web fica oculto. O boot da API rejeita memoria para o CRM
   de producao e confere as tabelas e a configuracao do storage antes de ouvir.
4. Para voltar, desligar `CRM_ENABLED` e reiniciar a API primeiro, reconstruir
   a web sem o flag e, se necessario, voltar a versao de software anterior
   que **nao** exponha o CRM demo. Manter tabelas e objetos. Qualquer recuperacao
   ou exclusao de dados deve ser revisada separadamente; nao apagar tabelas
   ou arquivos para desativar o CRM.
