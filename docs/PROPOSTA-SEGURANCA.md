# Proposta de correcoes de seguranca (fora do modulo CRM)

Levantamento defensivo de dezembro/2026 (somente leitura do codigo). Cada item
traz impacto e verificacao de regressao. Nenhuma destas mudancas foi aplicada;
o modulo CRM foi tratado separadamente (isolamento por login + R2 privado).

## P0 - antes de qualquer deploy

### 1. Usuarios seed com senha fixa
`apps/api/src/modules/auth/store.ts:48-52` cria contas de teste previsiveis em
todo ambiente.
- Impacto: com o app no ar, qualquer pessoa entra como admin.
- Correcao: so criar seeds quando `NODE_ENV !== "production"`, ou atras de
  `SEED_DEMO_USERS=true`.
- Regressao: testes de integracao usam os seeds; manter seeds em `test` e
  ajustar teste que prova ausencia dos seeds em producao.

### 2. Download de PDF sem consumo de creditos
`GET /api/v1/reports/:id/download` (reports/routes.ts:122-158) e
`GET /api/v1/admin/raw-reports/:id/file` (ingestion/routes.ts:42-58) servem o
PDF a qualquer client sem consumir creditos nem checar `user_laud_access`,
enquanto a leitura do detalhe consome (reports/routes.ts:100-115). Contradiz o
spec 002 ("cliente usa creditos para abrir").
- Impacto: laudos pagos de graca para qualquer conta registrada.
- Correcao: aplicar a mesma verificacao de creditos/acesso da rota de detalhe
  as duas rotas de arquivo.
- Regressao: teste de integracao: client sem creditos recebe 402/403 no
  download; client com creditos baixa normalmente.

### 3. SESSION_SECRET com default publico e salt global
`env.ts` aceita `SESSION_SECRET=change-me` em producao e o scrypt usa o segredo
como salt global (auth/store.ts:26-27): mesma senha gera o mesmo hash.
- Correcao: falhar o boot em producao se o segredo for o default; migrar para
  salt por usuario (scrypt com salt aleatorio armazenado junto ao hash).
- Regressao: login dos usuarios existentes precisa de migracao gradual
  (verifica formato antigo, re-grava no novo).

## P1 - endurecimento

### 4. Login sem rate limit
`POST /api/v1/auth/login` nao tem limite (so legal-topics tem). Correcao:
limiter por IP+email (ex.: 5 tentativas/minuto). Regressao: teste de 429 apos
N tentativas e login valido ainda funciona.

### 5. Cookie sem flag Secure
`buildSessionCookie` (auth/routes.ts:35-37) tem HttpOnly+SameSite=Lax, sem
Secure. Correcao: adicionar `Secure` quando NODE_ENV=production. Regressao:
login via HTTPS em staging mantem a sessao.

### 6. Verificacao de email desligada por default
`EMAIL_VERIFICATION_ENABLED=false`. Ligar em producao junto com SMTP real.

### 7. Sem CI
Nao ha GitHub Actions; nada roda `npm test` no merge. Correcao: workflow
minimo (typecheck + testes com Postgres de servico). Regressao: PR quebrando
teste fica bloqueado.

## Pontos ja bons (nao mexer)
- SQL parametrizado em todo o repositorio (conferido inclusive o SQL dinamico
  de ingestion/repository.ts).
- PDFs do R2 servidos por streaming autenticado pela aplicacao. A privacidade do bucket so pode ser confirmada na configuracao da Cloudflare.
- Filename sanitizado contra header injection; magic bytes do PDF conferidos.
- Signup so cria perfil client; CORS de origem unica; Authorization fora dos logs.
