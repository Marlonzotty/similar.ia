# Plano

1. Revisar fluxo Fastify/TypeScript, persistência JSONB/auditoria PostgreSQL, R2 privado, admin Next.js e modelo compartilhado.
2. Definir protocolo de prova assinada, verificador e CLI privada para ClamAV oficial com FreshClam atualizado; nenhuma chave privada na API.
3. Consumir prova na transação de revisão e vincular hash ao PDF. Preservar a separação entre escaneamento, anonimização visual, direitos e aprovação.
4. Aplicar projeção dos dados para clientes; bloquear placeholders na publicação de lotes.
5. Testar assinatura, replay, estado, armazenamento e acesso de clientes. Rodar lint de backend, build e testes de integração em PostgreSQL descartável. Verificar operação ClamAV em estação de teste antes de qualquer implantação.
6. Abrir PR. A implantação exige chave pública explícita, validação independente do scanner e revisão de cada edição.