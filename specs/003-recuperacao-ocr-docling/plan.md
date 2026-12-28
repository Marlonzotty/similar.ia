# Plano
1. Manter o importador original; acrescentar worker de recuperação acionado separadamente. O modo padrão apenas inventaria, `--apply` exige escopo explícito (`--limit` ou `--all`).
2. Python isolado, Docling para PDF com layout/tabelas e Tesseract CLI por/eng; modelos locais previamente provisionados, sem serviços remotos. Página a página para preservar proveniência. JSONL temporário protegido; original validado por checksum.
3. Validação e seleção conservadora em TypeScript; transação com bloqueio e comparação do estado de leitura, preservando metadados editoriais e invalidando somente análise/embeddings afetados pela mudança de texto. Reutilizar parser de catálogo e a mesma divisão por página.
4. Testes fictícios e QA; execução de produção depende de ambiente com acesso autorizado ao banco/R2, backup e capacidade. API atualiza catálogo após reinício/rehidratação; não publicar laudo nem consumir créditos.
