# Spec 004 — Importação de novos laudos com Docling

Receber lotes de PDFs já autorizados pelo administrador, a partir de uma pasta de trabalho privada. Antes de subir cada PDF, calcular SHA-256 e consultar o acervo. Processar OCR local (Spec 003), guardar o original no R2 privado e persistir texto, páginas, chunks e prévia no PostgreSQL. Publicação automática opcional somente após a elegibilidade editorial descrita abaixo.

## Critérios
- O importador pode usar a API HTTPS de produção, sem credenciais permanentes de banco/R2 e sem exigir processamento pesado do Render.
- Administrador identificado gera uma autorização temporária restrita à importação, revogável; cliente/revisor e token expirado/não autorizado são bloqueados.
- Limite por lote: 1500 documentos, 4 GiB e 48 horas; arquivo até 200 MiB/500 páginas. Uma autorização não dá acesso a PDF alheio, créditos, contas, publicação ou exclusão.
- Deduplicação global por SHA-256 antes do upload, reserva por lote e checksum; PUT privado e condicional, tamanho e tipo assinados, sem sobrescrever arquivos. Confirmar SHA-256 e tamanho do R2 antes da transação. Repetir com segurança; se outro lote importar simultaneamente, reaproveitar registro existente.
- No novo registro, manter ingestão pendente, comercial não vinculado. Persistir OCR com referência de página; falhas visíveis para revisão, não inventar códigos, não debitar créditos.
- Lote sequencial, relatório sem conteúdo privado, retomar após interrupções; nenhuma alteração nas origens Drive. Backup e piloto confirmados antes do lote real.

## Publicação automática com autorização administrativa
O administrador pode definir um custo inteiro de 1 a 100 créditos ao autorizar o lote. Isso registra uma política de publicação separada e cancelável pelo administrador, não concede poder de publicação ao importador. Expiração, renovação e encerramento do token não a cancelam; o cancelamento explícito da publicação impede publicações automáticas futuras, sem retirar as já publicadas. Ao concluir OCR aceitável, criar registro editorial em rascunho com campos estruturados e sem declarar o arquivo bruto anônimo. Após aprovação da ingestão e revisão editorial, somente se a política estiver vigente, a conta que autorizou continuar administradora verificada, o custo não tiver mudado, e o PDF editorial separado tiver anonimização comprovada, sem sensibilidade/dados pessoais, scan limpo e qualidade OCR aprovada, a transição existente de publicação ocorre automaticamente. Se faltar qualquer requisito, o item não é publicado. OCR, isoladamente, nunca é prova de anonimização. O PDF original não é divulgado.
