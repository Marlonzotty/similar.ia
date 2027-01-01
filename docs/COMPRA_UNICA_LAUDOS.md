# Compra única de laudos — Spec 007

A aquisição fica no par (user_id, laud_id), já único em user_laud_access. O servidor trava a linha da carteira do usuário na mesma transação antes de decidir se há aquisição. Reabrir aumenta somente a contagem de leitura e última data; o preço efetivamente pago, soma histórica e a carteira não mudam. Sem aquisição, saldo suficiente é obrigatório, e a transação de consumo, saldo e aquisição são atômicos. Se houver conflito inesperado na inserção, a transação inteira reverte. O download exige direito adquirido e não gera cobrança; publicação permanece obrigatória em toda rota.

Mesmo ID do laudo publicado, inclusive edição posterior ou reajuste, conserva o direito de quem adquiriu. Esta regra já existe para downloads e é agora aplicada também ao detalhe. Um novo ID de laudo representa nova aquisição, com preço vigente. O custo do catálogo permanece configurável (normalmente 1 crédito); não se altera retroativamente.

## Histórico e implantação
Não há migração nem exclusão/reembolso. Histórico anterior, inclusive consumo repetido, permanece intacto. Identificar eventuais divergências históricas em auditoria separada, sem alterar saldo automaticamente. Testar a revisão antes de implantar. Se o PR #28 estiver integrado, seu teste de caracterização de cobrança duplicada precisa passar a esperar saldo 9, uma transação de -1 e creditsCharged=0 após reabrir; não manter a expectativa que documentava o defeito. Não se aplica nenhuma publicação real deste PR.

## Teste local
Crie banco Postgres descartável no loopback nomeado similar_credit_test_... (sufixo alfanumérico), migre via npm run db:migrate usando DATABASE_URL apontado para ele. Configure TEST_LAUD_CREDIT_DATABASE_URL com o mesmo endereço e execute npm run test:laud-credits -w apps/api. Os usuários, arquivos e credenciais são fixtures; R2 simulado localmente.