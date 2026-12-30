# Spec 005 — Esteira editorial dos laudos importados

Objetivo: transformar laudos privados com OCR concluído em registros editoriais persistentes, sem duplicar os antigos e sem divulgar PDFs brutos. O administrador define o custo e a política de publicação de um lote específico, inclusive lotes já importados.

## Critérios
- Persistência editorial deve estar habilitada com migração aditiva, storage privado, sem alterar registros legados.
- A fila do lote selecionado é retomável e idempotente (100 por execução); admin ativo e verificado, custo 1–100, revogação respeitada. Não ampliar a credencial de importação.
- OCR concluído cria rascunho com os campos extraídos e evidência, inclusive CBO/CNAE quando comprovados. Rascunho não equivale a publicação: arquivo editorial separado, anonimização comprovada, ausência de dados pessoais/sensíveis, scan limpo, qualidade e aprovação regular são obrigatórios.
- Uma etapa posterior de anonimização automática deverá produzir uma cópia editorial sem conteúdo oculto, metadados, anexos, identificadores ou imagens identificáveis. Sem prova suficiente, encaminhar para revisão; nunca aprovar apenas por OCR/regex/IA. Confirmar direitos de publicação e custo antes de publicar.
- Após aprovação regular, política vigente publica pela transição existente. Originais e catálogo antigo permanecem intactos; sem vazamento ou cobrança indevida.
