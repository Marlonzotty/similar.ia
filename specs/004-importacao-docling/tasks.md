# Tarefas
- [x] Implementar autorização, reserva, verificação e persistência.
- [x] Implementar worker local HTTPS e interface admin.
- [x] Testar em banco descartável e armazenamento simulado, lint/build.
- [x] Separar revogação do acesso de importação e da política editorial; testar expiração, renovação e revogação independente.
- [ ] Validar backup, acesso de produção, cinco PDFs piloto.
- [ ] Importar todo o lote autorizado e comparar por checksum; reportar total, duplicados, falhas e OCR.

- [x] Corrigir decodificação UTF-8 da saída do Tesseract no Windows; testar bytes incompatíveis com CP1252.
- [x] Adicionar modo `--require-ocr` para manter extrações insuficientes na fila de reprocessamento local, sem gravar OCR vazio.
