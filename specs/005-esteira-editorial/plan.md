# Plano
1. Criar/validar schema editorial persistente de forma aditiva antes da ativação.
2. Reutilizar a criação de rascunhos do importador em fila administrativa explícita para lotes anteriores. Fixar custo e política sem reativar upload ou revogações.
3. Testar autorização, isolamento do lote, idempotência, concorrência, ausência de publicação e custo divergente.
4. Separadamente implementar e validar anonimização real (PDF reconstruído/redigido), scanner, verificação independente e direitos de publicação. Não liberar material bruto.
5. Teste integrado em banco descartável, deploy e ativação controlados; não alterar catálogo legado em uma migração.
