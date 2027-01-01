# Plano
1. Reutilizar a tabela user_laud_access e a transação existente que trava credit_wallets por usuário; nenhuma migração.
2. Só depois de adquirir a trava, consultar/registrar acesso existente. Se existir, atualizar apenas contagem e última leitura; retornar saldo sem débito. Se não existir, validar saldo, gravar transação, aquisição e novo saldo atomicamente; unicidade existente impede duplicidade.
3. Retornar creditsCharged opcional em ReportDetail; melhorar mensagens, mantendo compatibilidade com versões antigas de backend.
4. Teste Fastify com PostgreSQL descartável e armazenamento sintético local: concorrência, saldo zero, identidade separada, histórico anterior, mudança de preço e indisponibilidade de relatório.
5. Build, testes de regressão, integração local com PR #28; manter branches separadas, revisão antes de merge.