# Rotinas do escritório no CRM

## Leads
As quatro etapas de follow-up existentes continuam as mesmas; os totais são calculados apenas sobre leads da conta. Cada lead pode ter uma data de próximo retorno e uma ação anotada, ambas opcionais. Filtre pela etapa, data ou busque por nome, telefone, área, origem e ação. A lista prioriza retornos atrasados, de hoje, sem data, futuros e concluídos, sem pontuação inventada. Concluir não cria contrato nem cadastro automaticamente. A ação **Preparar cadastro do cliente** preenche o formulário existente, sem salvar até confirmação. Nenhuma mensagem ou lembrete externo é enviado.

A migração adiciona `crm_leads.next_contact_at` e `crm_leads.next_action` sem alterar os dados anteriores. O mesmo mecanismo aditivo de inicialização e readiness usado em Processos valida e, quando necessário, adiciona apenas essas colunas. Em produção, faça backup e use `npm run db:migrate` caso o usuário do serviço não tenha permissão de DDL. Recomenda-se validar um lead fictício antes de usar a rotina.

Referência de fluxo: [lead-triage](https://skills.sh/anthropics/knowledge-work-plugins/lead-triage). Adaptação determinística aos campos reais, sem instalar a skill nem enviar dados a terceiros.

## Clientes
Use o resumo do atendimento e a lista de documentos pendentes para registrar apenas informações necessárias e confirmadas. A lista de clientes permite pesquisa e filtro por status ou pendência documental; o status continua manual. Não há recomendação automática de aceitação de caso, nem envio de dados a IA.

A ficha reúne processos e documentos explicitamente vinculados pelo ID do cliente. Os botões de preparação preenchem o formulário, mas só salvar cria um registro. Ao editar um processo ou documento já existente, selecione um cliente cadastrado para vinculá-lo, ou mantenha o nome livre. Homônimos e registros antigos não são associados automaticamente; o vínculo continua estável se o nome do cliente for editado. O servidor valida que cliente e registro pertencem ao login autenticado; a ficha não expõe caminhos privados do R2. A lista de pendências é manual, não é inferida pelo número de anexos.

Migração aditiva: `crm_clients.intake_summary`, `crm_clients.pending_documents` e `crm_processes.client_id` (FK opcional). O vínculo em documentos usa a coluna que já existia. Startup e readiness verificam as novas colunas, sem apagar registros. Faça backup e valide a migração antes do deploy.

Referência: [client-intake](https://skills.sh/anthropics/claude-for-legal/client-intake), adaptada ao escritório, sem instalar a skill.

## Processos
Cadastre a data conferida, a fonte e o responsável pelo prazo. Fonte e responsável são opcionais e ficam associados ao registro do processo; o campo responsável não muda permissões nem dispara comunicações. Use **Filtrar por prazo** para ver processos vencidos, do dia ou de períodos futuros. Os agrupamentos comparam a data cadastrada com o dia civil de Brasília e não contam dias úteis, feriados ou suspensões judiciais. Processos concluídos não entram nos alertas. Não há disparo de notificação fora da tela.

A migração é aditiva e preserva os registros e permissões. Antes de publicar esta versão da API em um ambiente com `CRM_STORE=database`, reaplique `npm run db:migrate` nesse ambiente após backup. As novas colunas são opcionais; não é preciso preencher processos antigos ou recriar tabelas.

### Recuperação segura de um banco anterior ao PR #9

O deploy valida as tabelas do CRM antes de aceitar tráfego. Se somente os campos de prazo estiverem faltando, e a tabela tiver dono obrigatório, a API aplica a alteração aditiva e transacional, com limites de espera. Se as colunas já estiverem presentes, o deploy não executa DDL. Falhas de permissão, estrutura legada ou bloqueio de tabela interrompem o boot em vez de mascarar o problema. Nesse caso, execute a migração com o proprietário do banco após backup e valide a versão em homologação.

A rota `/api/v1/readiness` verifica as colunas opcionais de Processos e Leads quando o CRM usa PostgreSQL. Ela retorna 503 e `crmSchema: "failed"` quando não existem, mesmo que o banco responda ao `SELECT 1`. A validação não migra o banco nem expõe dados privados. Não altera anexos, laudos, objetos R2 ou dados históricos.

## Documentos
O CRM segue usando os anexos privados do R2, sem alterações de bucket, configuração ou permissões. PDF, PNG, JPG e DOCX são aceitos até 15 MB. O navegador e a API conferem o formato esperado; isso não substitui inspeção completa do PDF ou antivírus. Arquivos do CRM não são enviados ao OCR nem aparecem no catálogo de laudos.

Validação independente do extrator usado pela ingestão, com um PDF fictício e sem rede, R2, banco ou dados de cliente:

```bash
python scripts/qa_ocr.py
```

Requer OCRmyPDF, Tesseract com os idiomas `por` e `eng`, uma fonte DejaVu Sans e, no Python, `Pillow` e `pypdf`. Pode ser executado num ambiente virtual. O teste gera uma página rasterizada, confirma que ela exige OCR, roda o OCR local e valida que o extrator retorna a mesma página pesquisável. O teste não executa o contêiner de ingestão do Render.

## Mensagens
Use os modelos de confirmação, solicitação de documentos e atualização de andamento, ou clique em **Preparar rascunho** em um modelo salvo. Preencha os campos entre colchetes e use **Copiar rascunho**. A ação não envia nem grava a mensagem. **Salvar como modelo** cadastra deliberadamente um texto reutilizável; evite guardar dados pessoais em modelos.

## Referências
As rotinas foram adaptadas a partir de [deadlines](https://skills.sh/anthropics/claude-for-legal/deadlines), [pdf](https://skills.sh/anthropics/skills/pdf) e [client-letter](https://skills.sh/anthropics/claude-for-legal/client-letter). Não há dependência dessas skills na aplicação.
