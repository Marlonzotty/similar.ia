# Spec 003 — OCR e recuperação do acervo

**Objetivo:** recuperar a extração de todos os laudos brutos existentes, inclusive registros com status concluído sem texto útil, e produzir prévias pesquisáveis com CBO/CNAE, função, ano, UF e temas apenas quando comprovados no documento.

## Requisitos
- Inventário seco do acervo, inclusive importações incompletas; processamento explícito, paginado, com limite e possibilidade de repetir com segurança.
- Docling local com Tesseract português/inglês, leitura estruturada de tabelas e página de origem. Sem transmitir texto, PDF ou dados pessoais a modelos remotos; manter OCRmyPDF existente para a ingestão tradicional.
- Ler o original do R2 privado ou armazenamento local, verificar checksum SHA-256 e preservar todos os PDFs, referências, IDs, status editorial, aprovação, publicação, preços e créditos.
- Para cada documento, validar contagem e ordem das páginas, texto útil e qualidade. Se o texto candidato for insuficiente ou degradar evidência anterior, preservar o original da extração e indicar necessidade de revisão. Não inventar valores; conflitos devem permanecer sinalizados.
- Escrever texto, páginas, chunks, prévia e marcador de versão atomicamente, sem reprocessar sucesso da mesma versão salvo solicitação explícita. Não substituir dados se outro processo alterou a linha durante OCR. Falhas de um documento não impedem os demais.
- Relatório sem nomes, caminhos, OCR bruto ou segredos. Operação em ambiente privado dimensionado para CPU, com modelos previamente baixados, conexão PostgreSQL/R2 autorizada e backup verificado antes de aplicar.

## Aceite
1. Inventário conta todos os modelos, mesmo os com status done.
2. Teste PDF fictício digital e digitalizado, incluindo tabela e páginas separadas.
3. CBO/CNAE somente de cabeçalhos ou células inequívocas, com página correta.
4. Sucesso preserva referências, aprovação, vínculos e créditos; repetição não duplica registros; falha/conflito não sobrescrevem extração anterior.
5. Testes, lint e build; executar lote piloto antes de todo o acervo, contar sucesso, falhas, revisão e restantes. Não declarar OCR de produção concluído sem leitura do relatório real.
