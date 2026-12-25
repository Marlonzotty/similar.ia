# Prévia dos laudos importados

O catálogo importado usava o nome do arquivo (muitas vezes um SHA-256), os campos CBO/CNAE/UF/tese fixos como “Não informado” e o ano da importação. O texto extraído já estava armazenado em `raw_laud_documents.extracted_text`, com marcadores de página.

## OCR, evidência e privacidade

- Na inicialização, todos os laudos importados publicados são hidratados a partir do OCR/texto já existente, sem baixar novamente os PDFs, sem alteração de aprovação, publicação, preço ou saldo e sem chamadas pagas. Novas ingestões persistem a prévia em `metadata_json.catalogPreview`, sem sobrescrever as demais chaves.
- CBO/CNAE somente quando consta um código completo explicitamente identificado no texto; normalização de pontuação, página de origem e marcação de conflitos. São reconhecidos também campos numerados adjacentes do PPP quando o texto preserva a ordem clara das células e tabelas com separadores explícitos. Se a estrutura se perde, a extração não presume a posição. Se existem códigos distintos, o campo fica como não informado, com aviso de informações distintas a conferir; não convertemos profissão em CBO ou atividade em CNAE por adivinhação.
- UF, ano, função e tese são preenchidos de forma conservadora quando constam nos campos explícitos, e a função/tese deve corresponder ao vocabulário permitido. O ano de upload nunca é apresentado como ano do documento. As categorias ocupacionais são **menções** no OCR, não conclusão de exposição, insalubridade ou benefício.
- Antes do crédito, a API entrega campos estruturados, temas permitidos e referências de página, nunca nomes de arquivos, textos livres gerados pela IA, trechos brutos ou o hash interno da fonte. A extração ainda pode conter erros de OCR, e a análise final depende da leitura do original. O título passa a destacar função, tema ou código quando existe uma evidência e nunca é o nome bruto do arquivo.
- A busca semântica de importados envia ao provedor apenas a projeção estruturada, não o OCR bruto. Um PDF bruto importado não é presumido anonimizado para a geração jurídica externa. O conteúdo integral continua acessível conforme a compra existente. A rota de geração de tópicos também exige que o cliente tenha aberto aquele documento com créditos, pois retorna citações de conteúdo integral. Admin e revisor mantêm os acessos existentes.

## Etapa adicional com IA

Em **Admin → Base de laudos brutos**, a ação “Revisar prévia com IA” envia apenas os IDs dos temas reconhecidos e páginas (sem PDF, OCR bruto ou dados pessoais), com `store:false` e limite de 160 tokens de saída. A IA pode selecionar somente um tema já encontrado, ou nenhum; não cria códigos, nem divulga texto arbitrário. O resultado destaca um tema na prévia/title quando não há função identificada; não decide a tese jurídica. Respostas inválidas não substituem a prévia do OCR. A mesma versão do texto não é cobrada novamente; a revisão perde validade quando a fonte muda. Somente administradores podem dispará-la. Não há chamada de IA automática por busca nem no deploy.

Para processar um lote do acervo publicado por ordem de ID, em ambiente de manutenção autorizado:

```sh
npm run enrich:laudo-previews -w apps/api -- --limit 20
# Simulação acima: só indica a quantidade; não chama IA.
npm run enrich:laudo-previews -w apps/api -- --limit 20 --apply-ai
# Continuar informando o último ID concluído:
npm run enrich:laudo-previews -w apps/api -- --limit 20 --after UUID --apply-ai
```

O tamanho do lote é obrigatório, de 1 a 100 registros, e o processamento é sequencial. Interrompe-se na primeira falha de provedor/conflito. Após o lote via CLI, reinicie a API para atualizar as revisões persistidas em memória. Para ingestão de PDFs novos, `--ai-preview --limit 20` é opção explícita; OCR continua disponível sem chave. O modelo segue `AI_PROVIDER_MODEL`, separado do editor de Reels.

## Validação

`npm run test:catalog-preview -w apps/api` exige PostgreSQL de **teste descartável**, com a migração existente aplicada, contas seed habilitadas e `NODE_ENV=test` (`EDITORIAL_STORE=memory`). O teste usa um laudo fictício, provedor simulado e as rotas reais de busca, prévia, compra e tópicos. Não execute contra produção. Não há migração adicional.

A regressão PPP usa um PDF fictício de duas páginas e uma cópia rasterizada; o extrator real (pypdf) e o OCR local reconstituíram o CNAE da página 1 e o CBO da página 2. Os textos extraídos são cobertos por testes unitários, incluindo períodos distintos, células ausentes e identificadores adjacentes. A cobertura não significa que todo layout digitalizado preserve colunas; quando não for possível associar o código à célula, o sistema mantém a informação ausente.
