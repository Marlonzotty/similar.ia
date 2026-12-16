# Tarefas

## Contrato e persistência

- [ ] Identificar tabelas/modelos de ingestão e report e documentar o relacionamento atual.
- [x] Criar campo de vínculo único entre ingestão e report, se ainda não existir.
- [ ] Garantir que a referência do PDF no R2 seja preservada no report editorial.
- [ ] Adicionar auditoria para aprovação de ingestão, alteração de custo e publicação.

## API e domínio

- [ ] Separar semanticamente `approve ingestion` de `approve report`.
- [ ] Criar operação idempotente de criar/vincular report a partir de ingestão aprovada.
- [x] Validar `creditCost` obrigatório e inteiro positivo na transição `publish`.
- [x] Criar operação idempotente de vincular ingestão aprovada ao registro comercial.
- [ ] Rejeitar publicação sem vínculo válido ao item importado/PDF.
- [ ] Garantir que endpoints de cliente aceitem apenas `published` com custo válido.
- [ ] Adicionar testes para saldo insuficiente, publicação sem custo e retries.

## Interface

- [ ] Trocar o texto de aprovação da ingestão para indicar que é revisão do PDF, não publicação.
- [ ] Adicionar atalho “Criar/abrir registro comercial” usando o componente de formulário existente.
- [ ] Exibir estado do vínculo e custo pendente no dashboard de laudos importados.
- [ ] Bloquear/explicar publicação quando `creditCost` for inválido.
- [ ] Diferenciar badges: ingestão aprovada, em revisão, aprovado editorial e publicado.

## Verificação

- [ ] Testar fluxo completo R2 → revisão → custo → publicação → abertura com crédito.
- [ ] Testar que aprovação de ingestão isolada não aparece no catálogo do cliente.
- [ ] Executar `npm run test`, `npm run lint` e `npm run build`.
- [ ] Registrar evidências e pendências no checklist da feature.
