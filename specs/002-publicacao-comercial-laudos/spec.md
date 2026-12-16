# Spec: publicação comercial de laudos importados

## Objetivo

Garantir que um PDF importado no R2 só possa ser vendido depois de passar pelo fluxo editorial completo e estar ligado a um registro comercial/publicado com `creditCost` definido.

## Contexto

O sistema já possui saldo de créditos, desconto ao abrir, bloqueio por saldo insuficiente e custo configurável no registro de laudo. Hoje, porém, a ação **Laudos importados → Aprovar** aprova a ingestão do PDF e pode sugerir disponibilidade, embora não crie nem publique o registro comercial usado pelo fluxo de créditos.

O fluxo desejado é:

`Upload no R2 → revisão → definir créditos no admin → publicar → cliente usa créditos para abrir`

## Princípios

- Aprovação de ingestão não equivale a aprovação editorial nem a publicação comercial.
- Cliente só pode listar, abrir, baixar ou gerar tópicos para registros com `status = published`.
- Todo registro publicado precisa ter `creditCost` inteiro entre 1 e 100.
- O PDF do R2 deve estar associado ao registro comercial; não deve existir publicação “solta” baseada apenas no item bruto.
- A publicação continua restrita a admin e sujeita às validações existentes de anonimização, sensibilidade e malware scan.
- Não remover nem duplicar componentes existentes; adaptar as telas e serviços atuais.

## Requisitos funcionais

### RF-01 — Estados separados

O item importado deve manter seu estado de ingestão (`pending`/`approved` ou equivalente) separado do estado comercial/editorial do laudo (`draft`, `pending_review`, `approved`, `published`, etc.). A aprovação de ingestão não deve alterar o estado comercial para `published`.

### RF-02 — Encaminhamento para cadastro editorial

Após aprovar a ingestão, o admin deve conseguir criar ou vincular o registro editorial existente, preservando o identificador do item importado e a chave/URL do PDF no R2. A operação deve ser idempotente: aprovar novamente ou abrir o item não pode criar duplicatas.

### RF-03 — Definição obrigatória de créditos

O admin deve informar `creditCost` antes da publicação. O valor deve ser validado no backend; ausência, zero, decimal ou valor fora do limite deve impedir a publicação. O frontend deve exibir o custo atual e o motivo do bloqueio.

### RF-04 — Publicação comercial

Publicar deve alterar somente o registro editorial associado para `published`, preencher `publishedAt` e manter a referência ao PDF do R2. O item bruto pode continuar marcado como ingestão aprovada, mas isso não substitui o estado publicado.

### RF-05 — Proteção do acesso do cliente

Listagem, abertura, download e geração de tópicos para cliente devem rejeitar qualquer registro não publicado ou sem custo válido. O consumo de créditos deve ocorrer apenas depois das validações de elegibilidade e de forma transacional/idempotente conforme o mecanismo atual.

### RF-06 — Auditoria e rastreabilidade

Registrar quem aprovou a ingestão, quem criou/editou o registro comercial, quem definiu/alterou `creditCost` e quem publicou. O histórico deve permitir relacionar item bruto, registro editorial, arquivo do R2 e publicação.

### RF-07 — Mensagens operacionais

Usar mensagens distintas para: “ingestão aprovada”, “registro editorial ainda não criado”, “custo de créditos pendente” e “publicado e disponível para clientes”. Não usar “visível para todos” para uma aprovação que não seja publicação comercial.

## Regras de negócio

1. `ingestion.approvalStatus = approved` não é condição suficiente para acesso de cliente.
2. `report.status = published` é condição necessária para acesso de cliente.
3. `report.creditCost` deve ser inteiro positivo e estar no limite configurado pelo domínio/API.
4. O vínculo entre importação e registro comercial deve ser único por item importado, salvo ação explícita de relink auditada.
5. Se o PDF for substituído, o laudo deve retornar a uma etapa editorial segura antes de nova publicação.
6. Falha em uma etapa não pode debitar créditos nem publicar parcialmente.

## Cenários de aceitação

### Cenário 1 — Aprovar ingestão

**Dado** um PDF enviado ao R2 e aguardando revisão

**Quando** o admin clica em “Aprovar” na tela de laudos importados

**Então** a ingestão fica aprovada, o arquivo permanece rastreável e o item não aparece como laudo comercial publicado para o cliente.

### Cenário 2 — Criar registro comercial

**Dado** uma ingestão aprovada sem registro editorial

**Quando** o admin inicia o cadastro editorial

**Então** o registro é criado em `draft`, com vínculo ao item importado e ao PDF do R2, sem cobrança ou visibilidade para cliente.

### Cenário 3 — Publicação sem custo

**Dado** um laudo editorial aprovado, mas sem `creditCost` válido

**Quando** o admin tenta publicar

**Então** a API rejeita a operação e informa que o custo de créditos é obrigatório; o status permanece não publicado.

### Cenário 4 — Publicação válida

**Dado** um laudo aprovado, anonimizado, com scan limpo, sem sensibilidade bloqueante e `creditCost = 3`

**Quando** o admin publica

**Então** o registro passa a `published`, recebe `publishedAt`, fica disponível ao cliente e a tela de ingestão não é usada como fonte de disponibilidade comercial.

### Cenário 5 — Cliente sem saldo

**Dado** um laudo publicado com custo 3 e cliente com saldo 2

**Quando** o cliente tenta abrir

**Então** o acesso é bloqueado, nenhum crédito é debitado e o cliente recebe a mensagem de saldo insuficiente.

### Cenário 6 — Duplicidade

**Dado** uma ingestão já vinculada a um registro editorial

**Quando** o admin aprova ou processa o item novamente

**Então** o sistema reutiliza o vínculo existente e não cria outro laudo comercial.

## Fora de escopo

- Alterar o valor de créditos do cliente ou o fluxo de compra/recarga.
- Reestruturar o armazenamento do R2.
- Recriar a tela de revisão ou o componente de leitura.
- Fazer merge de branches.

## Critérios de pronto

- Nenhum item aprovado apenas na ingestão é acessível como produto comercial.
- É impossível publicar sem `creditCost` válido no backend.
- Existe vínculo persistido entre item importado, registro editorial e objeto do R2.
- Testes cobrem aprovação, publicação, bloqueio sem custo, acesso do cliente e idempotência.
- Auditoria e mensagens diferenciam ingestão aprovada de publicação.
