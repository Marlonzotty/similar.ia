# Ingestão de laudos brutos

O pipeline preserva o PDF original, cria um derivado pesquisável quando OCR é necessário e grava texto por página e por chunk no PostgreSQL.

## Infraestrutura local

```powershell
docker compose -f infra/docker-compose.yml up -d
npm run db:migrate
```

O PostgreSQL local usa a porta `55432` para não conflitar com instalações existentes.

## Executar ou retomar um lote

```powershell
npm run ingest:laudos -- --source "C:\caminho\dos\pdfs" --workers 4
```

Reexecutar o mesmo comando é seguro:

- arquivos são deduplicados por SHA-256;
- documentos concluídos são ignorados;
- falhas e interrupções são retomadas;
- somente uma instância do importador pode executar por vez;
- arquivos `.partial-*` nunca são promovidos a resultado final.

## Estratégia de OCR

1. Páginas com texto válido são preservadas (`mode skip`).
2. Se houver camada OCR antiga e defeituosa, o derivado é refeito (`mode redo`).
3. Se ainda não houver texto útil, OCR forçado é aplicado somente ao derivado (`mode force`).
4. Os originais em `data/laudos/originals` nunca são modificados.

Parâmetros padrão: português e inglês, correção de rotação, deskew, limpeza apenas para reconhecimento e otimização sem redução agressiva.

## Consultar progresso

```powershell
npm run ingest:status
```

Na aplicação, perfis `admin` e `reviewer` acessam `/admin/raw-reports`.

## Estrutura de dados

- `ingestion_runs`: auditoria de cada execução.
- `raw_laud_documents`: documento único por checksum e estado do processamento.
- `raw_laud_sources`: todos os caminhos de origem, inclusive cópias duplicadas.
- `raw_laud_pages`: texto e qualidade por página.
- `raw_laud_chunks`: blocos para análise e embeddings.

Análise por IA e embeddings permanecem bloqueados quando não há uma chave válida e segura em `.env`. Chaves nunca devem ser colocadas em `.env.example`.
