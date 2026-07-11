# SimilarIA - PRD Tecnico

## 1. Contexto e objetivo

SimilarIA e uma plataforma juridica para advogados pesquisarem laudos tecnicos similares por linguagem natural e filtros estruturados, com explicacao de similaridade, acesso ao laudo, e apoio a geracao de topicos juridicos. O backend proprio em Node.js substitui a ideia inicial de usar n8n como motor principal, concentrando ingestao, cadastro, classificacao, revisao, publicacao, busca e consumo por agente/API.

Objetivo do MVP:
- Permitir cadastro, revisao humana, aprovacao e publicacao de laudos tecnicos.
- Permitir busca textual com filtros juridico-tecnicos relevantes.
- Exibir resultados com justificativa de similaridade e acesso ao documento publicado.
- Disponibilizar area administrativa e area do cliente com papeis distintos.

## 2. Escopo do MVP

### In scope

- Backend proprio em Node.js para fluxo fim a fim de laudos.
- Area administrativa para cadastro, edicao, revisao, aprovacao, rejeicao e publicacao.
- Area do cliente para busca, filtros, visualizacao do laudo e geracao assistida de topicos juridicos.
- Upload e armazenamento de PDFs.
- Registro de status editorial e trilha de auditoria.
- Controle de acesso por papel.
- Regras minimas de LGPD, anonimização e restricao de acesso a documentos sensiveis.

### Out of scope

- Automacao total sem revisao humana.
- Marketplace aberto de documentos de terceiros.
- Treinamento de modelo proprietario.
- Pipeline OCR altamente especializado para todos os tipos de PDF ilegivel.
- Faturamento complexo, billing recorrente detalhado e gestao financeira completa.
- Recomendacoes juridicas autonomas sem lastro documental.

## 3. Evidencias do repositorio

### Estrutura encontrada

O repositorio validavel nesta workspace esta inicial/vazio.

Evidencias diretas da workspace:

```text
Comando: Get-ChildItem -Force
Resultado: sem itens listados em c:\app\similia.ia
```

```text
Comando: rg --files
Resultado: nenhum arquivo encontrado em c:\app\similia.ia
```

```text
Comando: git status --short
Resultado: fatal: not a git repository (or any of the parent directories): .git
```

### Padroes existentes

Nao foi possivel validar no repositorio:
- frontend existente;
- backend existente;
- package manager;
- scripts;
- entrypoints;
- rotas;
- componentes;
- Tailwind;
- shadcn/ui;
- autenticacao/autorizacao;
- API client;
- banco/ORM/migrations;
- logging/telemetria;
- testes.

### Lacunas encontradas

- Ausencia de arquivos de aplicacao na raiz da workspace.
- Ausencia de evidencias de monorepo ou estrutura de apps/packages.
- Ausencia de configuracao de frontend.
- Ausencia de configuracao de backend.
- Ausencia de pipeline de dados para PDFs e busca.
- Ausencia de definicao explicita de papeis, banco, auth e storage.

## 4. Evidencias dos documentos de produto enviados

Com base no texto anexado pelo usuario, o produto precisa contemplar:

- Busca por laudos similares com texto livre e filtros estruturados como CNAE, CBO, funcao, atividade real, agente agressivo, regiao, ano e tipo de tese.
- Backend proprio em Node.js substituindo n8n como motor principal.
- Area administrativa para adicionar, revisar, editar, aprovar, rejeitar e publicar laudos.
- Area do cliente para pesquisa, visualizacao de resultados, explicacao de similaridade, acesso ao laudo e geracao de topicos juridicos.
- UI juridica sofisticada, confiavel e institucional, evitando estetica generica de produto de IA.
- Preocupacao explicita com LGPD, anonimização e revisao humana.

## 5. Personas e jornadas

### Cliente advogado

Jornada principal:
1. Faz login ou inicia trial.
2. Pesquisa por linguagem natural ou filtros estruturados.
3. Analisa resultados ranqueados e a explicacao de similaridade.
4. Abre o laudo elegivel.
5. Gera topicos juridicos com base no resultado selecionado.
6. Salva historico, favoritos e downloads se esses itens entrarem no MVP final.

Dores:
- Dificuldade de localizar precedentes tecnicos comparaveis.
- Tempo alto para leitura de documentos extensos.
- Falta de rastreabilidade sobre por que um laudo foi sugerido.

### Administrador/revisor juridico

Jornada principal:
1. Recebe ou cadastra novo laudo bruto.
2. Faz upload do PDF e preenche metadados.
3. Revisa classificacao, qualidade, anonimização e enquadramento juridico-tecnico.
4. Aprova, rejeita ou solicita complementacao.
5. Publica o laudo apto para busca.
6. Audita uso, historico de alteracoes e qualidade da base.

Dores:
- Inconsistencia de classificacao.
- Risco de publicar documento com dado sensivel.
- Falta de fluxo editorial claro.

## 6. Funcionalidades principais

### Busca de laudos

- Busca por texto livre com suporte a termos tecnicos e juridicos.
- Indexacao de titulo, resumo tecnico, conclusao, funcao, atividade real, agentes nocivos, tags e possivel texto extraido do PDF.

### Filtros

- CNAE.
- CBO.
- Cargo/funcao.
- Estado/regiao.
- Ano.
- Agentes nocivos.
- Tipo de documento.
- Tipo de tese.
- Status de publicacao quando aplicavel ao admin.

### Resultado explicado

- Score de relevancia.
- Campos que mais contribuiram para a similaridade.
- Trechos resumidos ou atributos coincidentes.
- Aviso de que a explicacao apoia pesquisa e nao substitui analise juridica humana.

### Visualizacao de laudo

- Metadados estruturados.
- Resumo tecnico.
- Conclusao.
- Link seguro para PDF.
- Marcacao de restricoes de acesso e sensibilidade.

### Topicos juridicos

- Geracao assistida de topicos com base no laudo selecionado.
- Saida sempre ancorada nos dados estruturados e no documento associado.
- Necessidade de disclaimer e revisao humana.

### Area admin

- Dashboard editorial.
- Fila de revisao.
- CRUD de laudos.
- Controle de status.
- Auditoria.

### Cadastro/revisao/publicacao de laudos

Fluxo editorial sugerido:
1. Bruto.
2. Pendente de revisao.
3. Precisa complementar.
4. Aprovado.
5. Rejeitado.
6. Publicado.

## 7. Requisitos funcionais numerados

RF-01. O sistema deve permitir cadastro manual de laudo com upload de PDF e metadados obrigatorios.

RF-02. O sistema deve permitir extracao inicial de texto e classificacao assistida, sem eliminar a revisao humana.

RF-03. O sistema deve permitir ao admin editar titulo, cargo/funcao, CBO, CNAE, estado, regiao, ano, agentes nocivos, tipo de documento, fonte, resumo tecnico, conclusao, qualidade e tags.

RF-04. O sistema deve manter status editorial do laudo entre bruto, pendente de revisao, aprovado, rejeitado, precisa complementar e publicado.

RF-05. O sistema deve registrar autor, revisor, timestamps e justificativas de aprovacao/rejeicao.

RF-06. O sistema deve anonimizar ou sinalizar dados pessoais antes da publicacao.

RF-07. O sistema deve permitir busca por texto livre na area do cliente.

RF-08. O sistema deve permitir filtragem estruturada por CNAE, CBO, funcao, atividade real, agente nocivo, regiao, ano e tipo de tese/documento.

RF-09. O sistema deve exibir resultados ordenados por relevancia com explicacao resumida de similaridade.

RF-10. O sistema deve permitir visualizacao do laudo publicado e seus metadados.

RF-11. O sistema deve restringir acesso a documentos nao publicados ou sensiveis por papel e permissao.

RF-12. O sistema deve permitir geracao assistida de topicos juridicos com base em laudos selecionados.

RF-13. O sistema deve registrar historico de pesquisas do cliente.

RF-14. O sistema deve permitir favoritos e downloads se aprovados para o MVP final.

RF-15. O sistema deve expor API interna/externa controlada para consumo por agente, com autenticacao e limites de uso.

RF-16. O sistema deve manter trilha de auditoria para alteracoes de cadastro, revisao, publicacao e acesso a documentos.

## 8. Requisitos nao funcionais

- Seguranca: autenticacao forte, autorizacao por papel, links temporarios para PDFs, protecao contra acesso indevido.
- Privacidade: LGPD, minimizacao de dados, anonimização antes de publicacao e controle de base legal.
- Performance: busca principal com resposta alvo baixa o suficiente para uso operacional; recomendacao inicial de p95 abaixo de 2s para consultas comuns.
- Observabilidade: logs estruturados, metricas de busca e eventos de produto.
- Escalabilidade: separacao entre metadados, indices de busca e armazenamento de arquivos.
- Resiliencia: fila/reprocessamento para ingestao e OCR.
- Qualidade: revisao humana obrigatoria antes de publicacao.
- Acessibilidade: contraste adequado, navegacao por teclado e semantica minima adequada.

## 9. Modelo de dados conceitual

Entidades minimas recomendadas:

- `User`
  - id
  - nome
  - email
  - papel (`admin`, `revisor`, `cliente`)
  - status
  - created_at

- `Report`
  - id
  - titulo
  - cargo_funcao
  - cbo
  - cnae
  - estado
  - regiao
  - ano
  - atividade_real
  - agentes_nocivos
  - tipo_documento
  - tipo_tese
  - fonte
  - resumo_tecnico
  - conclusao
  - qualidade
  - tags
  - status_editorial
  - is_sensitive
  - published_at
  - created_by
  - reviewed_by
  - file_id

- `ReportFile`
  - id
  - storage_key
  - filename
  - mime_type
  - size_bytes
  - checksum
  - ocr_status
  - extraction_status

- `ReportRevision`
  - id
  - report_id
  - actor_id
  - action
  - notes
  - created_at

- `SearchQuery`
  - id
  - user_id
  - query_text
  - filters_json
  - created_at

- `SearchResultSnapshot`
  - id
  - search_query_id
  - report_id
  - score
  - explanation_json

- `GeneratedTopic`
  - id
  - user_id
  - report_id
  - prompt_context
  - output_text
  - model_ref
  - created_at

- `AuditEvent`
  - id
  - actor_id
  - entity_type
  - entity_id
  - event_type
  - payload_json
  - created_at

## 10. Contratos e integracoes previstos

Como o repositorio esta vazio, os contratos abaixo sao recomendacoes iniciais.

### API do agente

Recomendacao:
- API HTTP interna em Node.js.
- Endpoint de busca para consumo controlado por agente.
- Endpoint de geracao de topicos juridicos ancorado em IDs de laudos e metadados.

Contrato conceitual:
- `POST /api/search`
- `POST /api/reports/:id/topics`
- `GET /api/reports/:id`

Trade-off de abordagem:
- Busca apenas textual no MVP: menor complexidade operacional, pior recall semantico.
- Busca textual + reranking semantico: melhor qualidade, maior custo e operacao.
- Busca vetorial plena desde o inicio: melhor flexibilidade futura, mas exige decisoes antecipadas sobre embeddings, index e observabilidade.

### Upload/storage de PDFs

Recomendacao:
- Armazenar PDF em object storage compativel com URLs assinadas.
- Manter metadados e status no banco transacional.

Trade-off:
- Disco local: simples para prototipo, inadequado para seguranca e escala.
- Object storage: melhor para seguranca, expiracao de acesso e escalabilidade.

### Busca textual/vetorial, se aplicavel

Recomendacao em fases:
- MVP: busca textual estruturada com indice transacional/full-text.
- Fase seguinte: adicionar embeddings e reranking para explicacao de similaridade mais robusta.

## 11. Seguranca, permissoes e LGPD

- Papeis minimos: `admin`, `revisor`, `cliente`.
- O acesso a laudos nao publicados deve ser restrito a `admin` e `revisor`.
- O acesso a PDF publicado deve respeitar permissoes e gerar URL temporaria.
- Dados pessoais devem ser removidos, mascarados ou bloqueados antes de publicacao.
- Casos sob segredo de justica ou com restricao contratual devem ser excluidos da base publica e sinalizados no fluxo editorial.
- O sistema deve registrar consentimento/base legal operacional para uso documental quando aplicavel.
- O agente/LLM nao deve receber mais dados do que o necessario para a tarefa.

## 12. Observabilidade

### logs

- Logs estruturados por requisicao, usuario, papel, endpoint e correlacao.
- Logs de ingestao, OCR, classificacao, publicacao e busca.

### auditoria

- Eventos imutaveis de criacao, edicao, revisao, aprovacao, rejeicao, publicacao, download e acesso ao PDF.

### metricas

- Tempo de resposta de busca.
- Taxa de busca sem resultado.
- Volume de uploads.
- Taxa de rejeicao na revisao.
- Latencia e custo por chamada de IA.

### eventos de produto

- Pesquisa realizada.
- Resultado aberto.
- Laudo favoritado.
- Download iniciado.
- Topico juridico gerado.

## 13. UX/UI e identidade visual

### principios visuais

- Aparencia juridica premium, institucional e confiavel.
- Tons bordo, bege e carvao como base.
- Tipografia elegante e alta legibilidade.
- Layout limpo, denso o suficiente para trabalho serio, sem visual ludico.

### componentes esperados

- Busca principal com filtros laterais ou superiores.
- Cards/tabela de resultados com score e justificativa.
- Leitor/resumo de laudo.
- Dashboard admin com fila e status editorial.
- Formularios robustos de cadastro e revisao.

### restricoes: evitar estetica generica de IA

- Evitar gradientes neon, roxos padrao e elementos futuristas genericos.
- Evitar interface que pareca chatbot como fluxo principal.
- Priorizar linguagem de pesquisa juridica, curadoria documental e confiabilidade.

## 14. Edge cases e falhas esperadas

- PDF ilegivel ou sem OCR confiavel.
- Documento com dados pessoais nao anonimizados.
- Busca sem resultado relevante.
- Filtros excessivamente restritivos.
- Classificacao automatica inconsistente com revisao humana.
- Documento duplicado.
- Link de PDF expirado.
- Uso indevido do gerador de topicos juridicos para extrapolar alem da evidencia documental.
- Resultado aparentemente similar, mas sem aderencia juridica suficiente.

## 15. Criterios de aceite testaveis

CA-01. Um admin consegue cadastrar laudo com PDF e todos os campos obrigatorios.

CA-02. Um revisor consegue alterar status entre pendente de revisao, precisa complementar, aprovado e rejeitado com justificativa registrada.

CA-03. Apenas laudos publicados aparecem na busca do cliente.

CA-04. A busca aceita texto livre e filtros estruturados simultaneamente.

CA-05. Cada resultado exibe motivo resumido de similaridade.

CA-06. O cliente autenticado consegue abrir metadados e PDF de laudo permitido.

CA-07. O sistema impede publicacao de laudo marcado como contendo dado pessoal nao tratado.

CA-08. O sistema registra auditoria para upload, edicao, aprovacao, rejeicao, publicacao e download.

CA-09. O endpoint de geracao de topicos juridicos referencia explicitamente o laudo de origem.

CA-10. O backend proprio opera como camada principal do fluxo, sem dependencia de n8n para operacao core.

## 16. Plano de rollout

### Fase 0 - Fundacao

- Definir stack real do repositorio.
- Criar estrutura inicial de frontend e backend.
- Definir banco, auth, storage e observabilidade basica.

### Fase 1 - MVP operacional

- Cadastro e revisao de laudos.
- Upload de PDF.
- Busca textual com filtros.
- Visualizacao de laudo.
- Area admin e area cliente.

### Fase 2 - Qualidade de busca

- Melhorar ranqueamento.
- Adicionar explicacao mais robusta.
- Medir taxa de sucesso e buscas sem resultado.

### Fase 3 - IA assistiva

- Geracao de topicos juridicos.
- Possivel reranking semantico.
- Guardrails, custo e auditoria mais refinados.

## 17. Questoes em aberto

- Qual framework frontend sera adotado ou ja estava planejado?
- O backend Node.js sera Express, Fastify, NestJS ou outro?
- Qual banco de dados sera usado?
- Havera ORM? Se sim, qual?
- Qual provedor de storage armazenara os PDFs?
- O MVP exigira OCR nativo, terceirizado ou processamento manual assistido?
- A busca inicial sera apenas full-text ou ja tera indice vetorial/reranking?
- Quais papeis exatos existem alem de admin, revisor e cliente?
- O login sera proprio, SSO ou provedor terceirizado?
- Havera trial/autocadastro no MVP?
- Quais documentos podem entrar na base sob a perspectiva de direitos de uso e segredo de justica?
- Quais referencias visuais anexadas precisam ser traduzidas em componentes concretos quando a implementacao comecar?

## Recomendacao inicial minima

Como nao ha codebase validavel nesta workspace, a recomendacao inicial minima e:

- Frontend React + TypeScript com Tailwind e shadcn/ui, pela aderencia ao briefing de UI e produtividade.
- Backend Node.js com modulos separados para auth, reports, search, files, review, audit e agent.
- Banco relacional para metadados e auditoria.
- Object storage para PDFs.
- Busca textual no MVP, com espaco arquitetural para reranking semantico em fase posterior.

Essa recomendacao nao representa estado existente do repositorio; ela existe apenas para viabilizar o planejamento inicial diante da ausencia de implementacao local.
