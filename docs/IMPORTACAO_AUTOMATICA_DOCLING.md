# Importação automática de novos laudos (Spec 004)

## Autorizar e executar
O painel **Admin → Importados → Importação em lote** permite baixar uma autorização temporária privada. Somente uma conta administradora ativa e verificada pode autorizá-la. Renovar revoga a anterior. A autorização (48 h, 1500 documentos, 4 GiB) só permite reservar/confirmar novos PDFs e OCR; não permite acessar outros arquivos, publicar, alterar créditos ou administrar contas. Não compartilhar o arquivo JSON nem incluí-lo no Git. Encerre o acesso do importador após o trabalho. O cancelamento da política de publicação é independente.

Ao autorizar, é possível optar por publicação automática **apenas depois de revisão editorial** e informar o custo inteiro de 1 a 100 créditos. O OCR não comprova anonimização, consentimento, direitos de publicação ou ausência de conteúdo sensível/malware. O arquivo bruto sempre permanece no R2 privado; um rascunho editorial distinto é criado quando a extração for utilizável. A aprovação da ingestão e a revisão editorial do PDF anonimizado são obrigatórias. O servidor só publica elegíveis pelo fluxo já existente, com custo igual ao autorizado, scan limpo, ausência de dados pessoais e política ativa. O restante permanece pendente. Sem custo explicitamente informado, nunca se publica automaticamente. A política de cada lote continua vigente depois de expirar, renovar ou encerrar o acesso do importador. Se quiser interromper a publicação futura, use **Cancelar publicação automática** (todos os lotes da sua conta, sem alterar laudos já publicados). Se a aprovação retornar apenas "aprovado", confira os critérios e use a publicação manual pelo fluxo editorial normal quando o documento estiver apto.

Pré-requisito: backup verificável do PostgreSQL. O ambiente de OCR usa a instalação local e pesos offline da Spec 003 (`docs/RECUPERACAO_OCR_DOCLING.md`); o Render Free não precisa executar Docling nem receber chaves novas. A nova tabela é aditiva e preparada na primeira autorização administrativa. O worker usa HTTPS para falar com a API e URL PUT assinada por 15 minutos para o R2 (tamanho, tipo e `If-None-Match: *` assinados). O servidor confere tamanho e SHA-256 por streaming antes de gravar qualquer registro.

```sh
# conferir quantidade local sem baixar/spawn ou modificar o servidor
npm run import:laudos-docling -w apps/api -- --source /caminho/pdfs
# piloto privado de cinco PDFs (autorizar SEM publicação automática):
npm run import:laudos-docling -w apps/api -- --source /caminho/pdfs --config /caminho/privado/similar-import-autorizacao.json --apply --limit 5
# executar todos os PDFs restantes; deduplicação por SHA-256 antes da leitura OCR e do upload
npm run import:laudos-docling -w apps/api -- --source /caminho/pdfs --config /caminho/privado/similar-import-autorizacao.json --apply --all
```

Meça o tempo por documento no piloto e confirme a viabilidade do lote de 48 h. Renovar o acesso permite continuar sem reenviar duplicados, mas a política de publicação de cada arquivo continua sendo a do lote em que ele entrou. Não autorize preço ou publicação antes de verificar direitos e anonimização.

Alternativamente `--manifest /caminho/privado/manifest.json` aceita uma lista de objetos `{"path":"/arquivo.pdf","filename":"arquivo.pdf","sourceKey":"id-da-origem"}`. Não incluir dados de clientes no repositório. Os arquivos originais não são excluídos ou alterados. Docling roda no computador de manutenção, não no servidor web. Se a leitura falhar, o original é guardado e o admin vê o OCR pendente; repetir a recuperação de laudos antigos da Spec 003. Objetos ainda não confirmados podem permanecer no R2 privado após interrupção; a repetição usa o mesmo SHA e não sobrescreve. O relatório informa importados, duplicados, falhas de OCR e outros erros sem imprimir textos, filenames ou credenciais.

## QA
- Banco PostgreSQL descartável com rotas Fastify e R2 simulado: bloqueios para cliente/revisor, autorização separada, hash do token, reserva idempotente, bloqueio de outro lote, falha de verificação, criação de OCR e rascunho pendente, falha visível só ao admin, exclusão de duplicidade, revogação, e publicação condicional (serviço de publicação simulado; sem tocar no acervo).
- Presigner real com credenciais fictícias: assinatura inclui content-length, content-type e if-none-match, sem checksum SDK de payload vazio.
- Teste de OCR real da Spec 003 já aprovado. A execução de produção exige a autorização emitida por admin, acesso à origem e piloto aprovado.
