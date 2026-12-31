# Spec 006 — Validação editorial e scanner privado

## Objetivo

Permitir que um administrador anexe uma edição anonimizada escaneada em estação isolada, mesmo quando o serviço de hospedagem não dispõe de ClamAV. A estação assina uma prova vinculada ao arquivo e ao registro; a API continua sendo a autoridade da publicação.

## Critérios de aceitação

- Sem configuração explícita de scanner nem chave pública confiável, a edição fica pendente. A requisição não pode definir o resultado do scan.
- Prova Ed25519 reconhecida vincula ID do laudo, SHA-256, tamanho, ID único, data, versão do motor e das definições. Definições oficiais com idade máxima de 48h; prova com idade máxima de 24h até publicação; relógio futuro com tolerância de 1 minuto.
- Prova incorreta, modificada, vencida, reaproveitada ou de outra edição é recusada. O banco garante consumo único, inclusive em concorrência.
- Mudança de arquivo ou metadados reabre revisão. Antes de publicar checar integridade real do PDF no armazenamento e aprovação, anonimização, preço e política editorial. No download verificar hash da nova edição.
- Somente o admin autoriza; não há publicação automática por prova de scanner, nem divulgação de dados brutos. Cliente recebe nome do acervo genérico, sem nota editorial, e nome de download neutro. Prévia editorial não confirmada não pode publicar.
- Preservar registros publicados antigos. O fallback histórico de download de PDF bruto exige inventário e revisão separados; não afirmar que esses documentos são anonimizados.
- Validar com arquivos e usuários fictícios, sem banco, R2 ou documentos de produção.