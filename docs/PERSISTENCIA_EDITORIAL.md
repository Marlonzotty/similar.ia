# Persistência editorial dos laudos

O fluxo persistente usa PostgreSQL para metadados, estados e trilha de auditoria e usa o armazenamento R2 privado existente dos laudos para PDFs da edição. As chaves sob `editorial/` são geradas pelo servidor. As chaves do acervo importado e o bucket do CRM não mudam. A migração adiciona duas tabelas e não renomeia, republica, apaga ou tenta reconstruir laudos antigos.

## Comportamento

- `EDITORIAL_STORE=database`: busca e painel leem os registros editoriais persistidos e o acervo importado; edição e auditoria são gravadas na mesma transação. Uma mudança concorrente devolve 409 em vez de sobrescrever a outra.
- Se o PDF não chegar ao R2, a API devolve erro sem trocar o arquivo ou o estado anterior. Um novo arquivo recebe chave própria. Trocar o PDF volta o laudo a rascunho e reabre anonimização e revisão. Alterar metadados de um laudo editorial publicado também o devolve à revisão.
- Só um administrador pode publicar. A versão precisa estar aprovada, anonimizada, sem dados pessoais, com verificação de segurança limpa, um custo válido em créditos e PDF realmente disponível com o tamanho/tipo esperado. Um aprovado na **importação** não é publicado pelo processo editorial.
- A API só entrega o arquivo por rota autenticada e seguindo a regra existente de créditos. Não há link público. Não habilita OCR automático para anexos editoriais nem passa novos PDFs ao provedor de IA. A configuração de OCR da importação em lote continua separada; sessões de login ainda não são persistidas por esta mudança.
- `EDITORIAL_STORE=memory` preserva o modo atual durante o rollout; usar apenas para desenvolvimento ou enquanto o modo de produção ainda não foi habilitado. Não desligar a persistência como procedimento de rotina após gravar laudos novos.

## Preparar ambiente de homologação

1. Antes de reiniciar a API em uso, se ainda houver rascunhos, metadados, PDF ou histórico mantidos em memória, exportá-los com acesso autorizado. Confirmar que o backup local tem os PDFs originais e, separadamente, os metadados e o histórico que precisam ser conservados. O backup do Postgres protege o estado já persistido, não memória de outro processo.
2. Fazer backup verificável do banco e checar a restauração em homologação. Aplicar `npm run db:migrate`. A reaplicação é segura e não requer reset. Validar o esquema antes de iniciar a nova API.
3. Confirmar que `STORAGE_ENDPOINT` é HTTPS em produção, que `STORAGE_BUCKET` tem acesso exclusivamente privado e que a conta de serviço pode gravar e ler os objetos editoriais. Não habilitar acesso público nem usar as credenciais do bucket CRM.
4. Configurar o executável local de ClamAV por `EDITORIAL_CLAMSCAN_PATH` e manter as assinaturas atualizadas. Sem verificação configurada, o PDF fica pendente; falha na verificação não permite publicar. O caminho é configuração do servidor, não entrada da requisição. Reanexar o PDF em ambiente configurado para escanear/validar. Ver [documentação do ClamAV](https://docs.clamav.net/manual/Usage/Scanning.html).
5. Ligar `EDITORIAL_STORE=database` no ambiente de homologação e usar dois usuários fictícios. Criar rascunho, anexar PDF, confirmar anonimização, aprovar e publicar. Reiniciar a API; abrir e baixar o mesmo arquivo autenticado e checar o histórico. Simular R2 temporariamente indisponível e assegurar que o anexo publicado anterior não foi perdido. Comparar as contagens de importados, registros do CRM e créditos antes/depois do rollout, sem usar a experiência de teste para debitar créditos reais. Validar o OCR já existente com um PDF escaneado fictício como teste separado.
6. Só depois do teste, habilitar no ambiente real em janela de mudança com backup e checagem. Após o primeiro uso em modo persistente, não voltar para o modo em memória para editar. Em incidente, suspender novas edições e manter banco/bucket intactos enquanto se corrige ou se decide uma restauração.

A aplicação não apaga objetos antigos. Se upload e gravação no SQL se desencontrarem, ou em substituição de documento, pode existir um objeto sem referência ativa. Inventariar e reconciliar em processo separado, considerando retenção/backup; nunca apagar automaticamente uma chave que possa ainda ser referenciada.

## Teste de regressão reproduzível

Em PostgreSQL descartável **no loopback**, criar um banco chamado `similar_editorial_test_...` (sufixo alfanumérico), migrar e rodar `npm run test:editorial -w apps/api` com `TEST_EDITORIAL_DATABASE_URL` apontando para ele. O teste sobe dois processos da API em sequência e simula R2 e scanner localmente; não testa as credenciais reais, assinaturas do antivírus nem dependências de OCR do ambiente de produção.

## Lotes anteriores (Spec 005)
Com o modo persistente já validado, o admin titular pode consultar os lotes em Laudos brutos, selecionar um lote e autorizar custo de 1 a 100 créditos. A preparação em grupos de até 100 cria somente rascunhos idempotentes, preservando PDF original, qualidade, estados de aprovação e registros legados. O modo database prepara o schema aditivo na inicialização. Nenhuma publicação ou anonimização é executada pela preparação. Lotes revogados ou com custo diferente são recusados; o token de importação não pode executar esta operação. A publicação continua dependente de direitos, cópia editorial anonimizada, scan limpo, aprovação e política vigente.
