# Recuperação OCR de todo o acervo (Spec 003)

O importador antigo ignora arquivos com `extraction_status=done` mesmo se a extração estiver vazia. A recuperação verifica todos os registros da tabela `raw_laud_documents`, sem criar novos registros e sem alterar os PDFs armazenados. Docling processa cada página localmente com Tesseract em português e inglês, incluindo tabelas. O texto estruturado alimenta a prévia já existente; CBO/CNAE continuam dependendo de evidência explícita e conflitos não são resolvidos por adivinhação.

## Preparação (ambiente de manutenção privado)

Não execute no processo web gratuito do Render (CPU/RAM/tempo limitados). Use um computador/worker privado com recursos suficientes, conexão já autorizada ao mesmo PostgreSQL, e credenciais R2 de leitura no ambiente local. Não copie segredos para comandos compartilhados, Git, logs ou browser. Faça backup verificável do banco antes de `--apply`.

- Python 3.12 em venv isolado; Tesseract CLI com `por` e `eng` instalados. Preferir CPU, não instalar PyTorch CUDA se não houver GPU.
- Instalar dependências da versão do worker:

```sh
python -m venv .venv-docling
# Ajuste ativação e caminhos ao SO; instale torch/torchvision CPU conforme documentação oficial.
.venv-docling/bin/python -m pip install --index-url https://download.pytorch.org/whl/cpu torch torchvision
.venv-docling/bin/python -m pip install -r scripts/requirements-docling.txt
```

Pré-baixar os pesos públicos antes de acessar documentos; veja [guia de modelos locais](https://docling-project.github.io/docling/usage/advanced_options/). Exemplo com a versão fixada:

```sh
.venv-docling/bin/python -c "from pathlib import Path; from docling.utils.model_downloader import download_models; download_models(Path('models-docling'), with_form_field_classifier=False, with_code_formula=False, with_picture_classifier=False, with_rapidocr=False)"
```

Configurar `DOCLING_PYTHON` e `DOCLING_ARTIFACTS_PATH` com caminhos absolutos do interpretador e modelos; `TESSDATA_PREFIX` se necessário. Configurar `DATABASE_URL`, `DATABASE_SSL` e variáveis `STORAGE_*` já usadas no servidor por meio de um gerenciador de segredos. O subprocesso Python recebe uma lista mínima de variáveis sem credenciais. Executa com serviços remotos e plugins externos desabilitados, modelos offline e sem chamadas de IA pagas.

## Inventário, piloto e lote

```sh
# Padrão: somente SELECT, não baixa PDFs, não modifica banco.
npm run recover:laudos-docling -w apps/api
# Somente após backup: piloto com os primeiros cinco registros.
npm run recover:laudos-docling -w apps/api -- --apply --limit 5
# Depois de conferir a extração e preservar os originais, todos os restantes.
npm run recover:laudos-docling -w apps/api -- --apply --all
# Retomada específica pelo último ID do relatório (UUID):
npm run recover:laudos-docling -w apps/api -- --apply --limit 20 --after UUID
# Repetir inclusive sucessos da versão atual apenas quando necessário:
npm run recover:laudos-docling -w apps/api -- --apply --limit 5 --retry
```

O worker é sequencial, pagina por UUID, verifica checksum do original, usa diretório temporário privado removido por documento, limita PDF a 200 MiB, 500 páginas e 30 minutos, e não envia ou sobrescreve nada no R2. Não processar dois workers simultaneamente. A transação verifica a versão atual da linha, preserva aprovações, vínculos comerciais, status de publicação e créditos. Se as páginas ou evidências anteriores regredirem, permanece a extração anterior e é registrada a necessidade de revisão. Quando o OCR muda, os índices/embeddings e a análise antiga são invalidados para não misturar versões. O relatório apresenta contagens, UUIDs e status, sem nomes nem conteúdo de laudo. Código 2 indica falha, revisão ou alteração concorrente; basta repetir para retomar sem duplicatas.

Laudos acima dos limites requerem preparação separada; não são falsamente marcados como recuperados. O status de arquivo PDF pesquisável não é alterado: Docling cria texto estruturado no PostgreSQL, não grava uma nova camada no PDF. OCRmyPDF continua o mecanismo original para derivados pesquisáveis. Após a execução, re-hidratar/reiniciar a API segundo a rotina de manutenção (não é preciso re-publicar os laudos). Validar o catálogo e o acesso do cliente, incluindo créditos, com autorização.

Referências: [Docling, skill oficial](https://github.com/docling-project/docling/blob/main/docling/.agents/skills/docling/SKILL.md), [OCR de página inteira](https://docling-project.github.io/docling/_generated/examples/full_page_ocr/).

Se usar uma pasta personalizada de tessdata, preservar também os diretórios `configs` e `tessconfigs` do Tesseract: sem o arquivo de configuração TSV, o OCR pode falhar mesmo com os idiomas instalados.

## Evidência de QA local (28/12/2026)
- Docling 2.159.2 em CPU e Tesseract por/eng com pesos locais. Um PDF digital fictício e a versão de duas páginas rasterizadas foram convertidos integralmente; CBO 7825-10 na página 2, CNAE 10.11-2/01 na página 1 e tabela de exemplo foram recuperados. Um primeiro scan de menor qualidade leu um dígito como colchete; o parser não adivinhou o código.
- PostgreSQL descartável: um item publicado marcado `done` sem texto e um item com PDF faltante. Inventário sem alterações, reprocessamento do primeiro, preservação de vínculo/custo/saldo/PDF, duas páginas gravadas, falha do segundo sem sobrescrever o texto original, retomada sem processar novamente o sucesso.
- 25 testes unitários existentes e novos passaram executados com `node --import tsx`; lint e build passaram. O teste de integração usou banco local descartável e arquivos fictícios, não o R2 ou o banco de produção.
- Produção: ainda requer backup, acesso PostgreSQL/R2 e piloto. Não há contagem de recuperação de produção nesta entrega.
