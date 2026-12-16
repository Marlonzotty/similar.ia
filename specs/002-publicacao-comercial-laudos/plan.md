# Plano de implementação

## Abordagem

Evoluir os módulos existentes de ingestão, reports e admin-review, mantendo os componentes atuais e corrigindo o contrato entre eles.

## Fases

1. Mapear o modelo persistido e localizar o identificador da ingestão, a chave do R2 e o registro de report.
2. Adicionar vínculo único entre ingestão e report, com migração segura e backfill somente quando a relação puder ser comprovada.
3. Ajustar serviço/API de aprovação da ingestão para retornar estado de encaminhamento, sem prometer publicação.
4. Tornar `creditCost` obrigatório na transição de publicação no backend e refletir a validação no formulário existente.
5. Ajustar dashboard/detalhe para estados e mensagens distintos e ação de criar/abrir registro editorial.
6. Garantir que endpoints de cliente usem exclusivamente `published` e custo validado.
7. Cobrir testes unitários, integração/API e fluxo de interface; validar build e lint.

## Pontos de atenção

- Não aplicar default `1` na validação de publicação quando o custo estiver ausente; o default existente pode continuar apenas para compatibilidade de leitura onde não houver risco comercial.
- Evitar dupla cobrança em retry de abertura.
- Não expor URL privada do R2 para cliente sem passar pelas regras atuais de acesso.
- Preservar mudanças locais existentes e não executar merge.
