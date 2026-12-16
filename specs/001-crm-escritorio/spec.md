# Spec - CRM do escritorio

Origem: video de referencia enviado pela equipe (walkthrough de um CRM em Notion,
workspace "CRM HQ", voltado para advogados). Cada aba do Notion vira uma secao do
modulo. Formato: Spec Kit (spec, plan, tasks), seguindo as convencoes do repo
(PRD.md, Spec.md, docs/IMPLEMENTACAO_LINEAR.md).

## 1. Contexto e objetivo

O escritorio precisa de um CRM simples para nao perder leads nem prazos: cadastro
de leads com acompanhamento de follow-ups, cadastro de clientes, processos em
andamento, documentos dos clientes, modelos de mensagens, planejamento de redes
sociais, prompts de IA e um playbook de operacao do escritorio.

Objetivo do MVP:
- Centralizar o funil de leads com estagio de follow-up visivel.
- Manter clientes, processos, documentos e prazos consultaveis em um so lugar.
- Reusar modelos de mensagens e prompts validados pelo escritorio.
- Documentar a operacao (do primeiro contato ao pos venda) como playbook vivo.

## 2. Escopo

### In scope

- CRUD (criar, listar, atualizar) das colecoes do CRM via API autenticada.
- Pagina web `/crm` com uma aba por secao, tabela de registros e formulario.
- Sementes iniciais: modelos de mensagens e as 10 etapas do playbook do video.
- Tabelas `crm_*` no schema do banco.

### Out of scope

- Exclusao de registros (o video nao mostra; status cobre o encerramento).
- Envio real de WhatsApp/e-mail (os modelos sao copiaveis, nao automatizados).
- Views de quadro e calendario (o Notion mostra Tabela/Quadro/Calendario).
- Persistencia efetiva nas tabelas `crm_*` (store em memoria, como os demais
  modulos do MVP).

## 3. Funcionalidades (mapeadas do video)

| # | Aba do video | Funcionalidade | Campos principais |
| --- | --- | --- | --- |
| 1 | CRM | Pipeline de leads | nome, 1o contato, telefone, area, OBS, origem, ultimo contato, follow up, valor passado |
| 2 | CLIENTES | Cadastro de clientes | nome, status, area, valor, forma de pagamento, telefone, OBS |
| 3 | Mensagens de Follow ups | Modelos de follow-up | categoria, titulo, conteudo |
| 4 | Whatsapp | Respostas para objecoes | categoria whatsapp_objecao, titulo, conteudo |
| 5 | Processos em andamento | Controle de processos | cliente, tribunal, numero, ajuizamento, fase, prazo de manifestacao, status |
| 6 | Clientes ativos | Carteira ativa | coberto por CLIENTES (status) |
| 7 | Documentos do cliente | Acervo de documentos | cliente, titulo, link do arquivo, observacao |
| 8 | Prompts | Prompts de IA | titulo, finalidade, conteudo |
| 9 | Redes sociais | Planejamento de posts | rede, formato, titulo, tema, data, status, legenda, inspiracao |
| 10 | ESCRITORIO INTELIGENTE | Playbook operacional | etapa, titulo, orientacoes |

## 4. Historias de usuario

1. Como advogada, cadastro um lead com telefone e origem para iniciar o funil.
2. Como advogada, avanco o estagio de follow-up (1, 2, 3, concluido) para nao
   perder o timing do contato.
3. Como advogada, registro o processo com tribunal, numero e prazo de
   manifestacao para consultar rapido quando precisar.
4. Como advogada, guardo documentos do cliente com observacao para nao pedir de
   novo.
5. Como advogada, copio um modelo de mensagem (follow-up, objecao de preco,
   pos-reuniao) para responder o cliente.
6. Como advogada, planejo posts com data e status para manter constancia nas
   redes.
7. Como equipe, consulto o playbook para padronizar primeiro contato, reuniao,
   acompanhamento e pos venda.

## 5. Regras e criterios de aceite

- Leitura (`GET /api/v1/crm/*`): qualquer perfil autenticado.
- Escrita (`POST`, `PATCH`): admin e reviewer; client recebe 403.
- `PATCH` em id inexistente retorna 404.
- Playbook nasce com as 10 etapas do video; modelos de mensagem nascem com os
  exemplos do video, incluindo ao menos um de whatsapp_objecao.
- Enums fechados para status/estagios/categorias, refletidos no banco (CHECK).
- Datas opcionais; valores monetarios nao negativos.

## 6. Questoes resolvidas

- "Inspect kit" = Spec Kit do GitHub (confirmado pela solicitante): entrega
  organizada em spec.md, plan.md e tasks.md.
- O modulo vive dentro do monorepo SimilarIA como feature nova, sem alterar o
  fluxo de laudos.
