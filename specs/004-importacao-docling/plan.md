# Plano
1. Autorização de importador HTTPS no admin; tabelas aditivas de autorização/reserva com hash do token e limites.
2. Destino privado R2 por SHA-256: URL PUT temporária e condicional, verificar o hash em streaming no servidor.
3. Reusar Docling local da Spec 003. CLI verifica duplicidade, faz OCR, envia original para R2 e finaliza em transação. Não roda IA externa.
4. Mostrar novos registros e falhas ao admin; respeitar o paywall, revisão e catálogo existentes.
5. Testes de autorização, duplicidade, upload, limites, persistência/retry, build. Backup e teste piloto em produção antes de processar todos.

### Operação em Windows
- O subprocesso Python roda em UTF-8 explicitamente. O Tesseract CLI é lido como UTF-8 (também na leitura linear de confirmação de códigos).
- `--require-ocr` torna o worker estrito: falhas do extrator ou texto insuficiente não enviam o PDF ao R2 nem criam um registro bruto vazio; o item fica pendente para nova tentativa da operação. A reserva é idempotente. As páginas fracas ainda exigem revisão editorial.
