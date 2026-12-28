# Plano
1. Autorização de importador HTTPS no admin; tabelas aditivas de autorização/reserva com hash do token e limites.
2. Destino privado R2 por SHA-256: URL PUT temporária e condicional, verificar o hash em streaming no servidor.
3. Reusar Docling local da Spec 003. CLI verifica duplicidade, faz OCR, envia original para R2 e finaliza em transação. Não roda IA externa.
4. Mostrar novos registros e falhas ao admin; respeitar o paywall, revisão e catálogo existentes.
5. Testes de autorização, duplicidade, upload, limites, persistência/retry, build. Backup e teste piloto em produção antes de processar todos.
