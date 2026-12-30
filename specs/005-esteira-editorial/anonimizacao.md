# Candidatos editoriais privados

A publicação não é uma operação do OCR. O lote de 30/12 usa preço autorizado de
1 crédito por laudo, sem alterar os preços do catálogo anterior.

`editorial_redaction_candidate.py` gera apenas um rascunho rasterizado para
revisão. Use um ambiente Python isolado com PyMuPDF, Pillow e Tesseract
(por+eng). O processamento é local. Exemplo:

```powershell
python scripts/editorial_redaction_candidate.py arquivo-original.pdf candidato-privado.pdf
python scripts/test_editorial_redaction_candidate.py
```

O candidato é marcado como rascunho e não é publicável. O script detecta
padrões explícitos (documentos, e-mails, telefone, cabeçalhos identificadores)
na leitura visual e no texto nativo, mascara linhas e verifica novamente os
pixels. Reconstrói um PDF sem reaproveitar objetos, anexos, metadados ou camada
textual dos originais. A saída JSON informa contagens e nunca reproduz o texto.

As regras não reconhecem todas as pessoas, imagens, assinaturas, textos
manuscritos, identificadores indiretos ou falhas do OCR. Mesmo zero alertas
não autoriza publicação. Revisar cada página e confirmar direitos de
comercialização; gerar depois arquivo editorial final separado e verificá-lo
pelo fluxo de revisão e scanner já existente. Nunca marcar automaticamente
um candidato como anonimizado/aprovado. Não executar contra o catálogo legado.
