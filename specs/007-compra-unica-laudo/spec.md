# Spec 007 — Desbloqueio único por usuário e laudo

## Problema
A rota GET de detalhe debita o custo a cada abertura, inclusive laudo já desbloqueado. Download já consulta user_laud_access. A regra comercial é cobrar apenas no primeiro acesso de cada usuário ao laudo (ao preço definido pelo catálogo, normalmente 1 crédito).

## Aceite
- Chave de aquisição existente (user_id, laud_id); preservar direitos adquiridos, inclusive saldo atual zero e alterações posteriores de edição/preço no mesmo ID. Outro ID é outra aquisição.
- Duas leituras simultâneas do mesmo laudo em carteira de um crédito resultam em dois acessos OK e uma única transação de -1. Concorrência de laudos distintos não permite saldo negativo.
- Primeira abertura sem saldo retorna 402, sem adquirir direito ou gerar transação. Outro usuário não herda direito.
- Reabertura/reload e download repetido não consomem créditos. Acesso_count pode continuar registrando leituras; total_credits_spent e preço pago não são reescritos.
- Preservar histórico/transações já existentes, inclusive débitos duplicados; nenhuma devolução ou ajuste retroativo automático. Não mudar preço configurável, regras de publicação, identidades ou dados.
- UI deve mostrar o custo atual de primeiro acesso; API informa explicitamente creditsCharged (0 ou preço efetivamente debitado) para contrapor acesso já desbloqueado.
- Testes exclusivamente locais/descartáveis; PR separado de scanner/editorial, sem deploy/merge.