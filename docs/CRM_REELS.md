# Estúdio de Reels

A aba Redes sociais dá acesso a /crm/reels. Selecione um vídeo ou foto de até 100 MB, ajuste o início e duração (máximo 10 segundos), escreva o gancho e escolha tamanho e posição do texto. A prévia e a exportação compartilham o mesmo Canvas 720×1280 (9:16), com recorte central. O vídeo sai sem áudio para adicionar música na rede social. A legenda fica separada, editável e copiável. Não há publicação automática. O fluxo guiado inclui Contexto → Gancho → Vídeo/foto → Legenda → Baixar. Duas rotas autenticadas usam o provedor de IA configurado para três ganchos originais e legenda com tópicos; sem arquivos, credenciais, laudos ou registros de clientes. Os limites em memória por conta e por instância protegem o custo. Se o provedor estiver indisponível, o editor aceita texto manual. A IA não valida normas ou fatos; revise antes de publicar. As preferências de perfil (sem conteúdo de cliente) ficam neste navegador, separadas pelo ID da conta.

A exportação usa MediaRecorder e Canvas captureStream: prioriza MP4 quando suportado e identifica claramente a alternativa WebM quando necessário. A compatibilidade depende do navegador, formato e codecs disponíveis.

## Ciclo de vida e privacidade
- Arquivos de origem e saída usam URLs de objeto e memória locais; nenhuma chamada de upload, R2, banco, cache de aplicação ou armazenamento persistente.
- Expiração absoluta de 15 minutos começa ao selecionar o arquivo, não é renovada por edição ou renderização. Timer e checagem ao retornar à página/e durante ações descartam a mídia. Se a aba estiver suspensa, a limpeza é feita assim que a execução retoma.
- Ao iniciar o download, a sessão é removida; a URL temporária da saída é revogada após uma curta janela para o navegador consumir o arquivo. O arquivo baixado e seu vídeo original no dispositivo não são apagados.
- Remover, selecionar outro vídeo, navegar para fora e recarregar também descartam as referências e cancelam renderização em andamento. Não há migração nem mudança na API.

Suporta fonte, contorno/caixa, cor, contraste automático, ajuste vertical e lista na tela. Navegadores integrados a redes sociais recebem recomendação para abrir Safari/Chrome antes de baixar.

## Controle de custo da IA
O modelo editorial é configurável por `REELS_AI_MODEL`, com padrão `gpt-6-luna`. Para Luna, o esforço de raciocínio é `none`. Cada geração de ganchos tem limite de 100 tokens de saída (três opções curtas); cada legenda, até 400 tokens, pois precisa entregar também os tópicos. O limite é imposto pelo backend, não pelo cliente. `AI_PROVIDER_MODEL` permanece separado para a análise de laudos. A mesma chave privada `AI_PROVIDER_API_KEY` é usada no servidor. Sem chave, o modo manual continua disponível.

Preços e disponibilidade devem ser conferidos na [documentação do modelo](https://developers.openai.com/api/docs/models/gpt-6-luna).

## Briefing editorial
O contexto da publicação inclui especialidade, tema, público, objetivo e um recorte de até 700 caracteres. O mesmo briefing é enviado às rotas de ganchos e legenda, junto com o gancho selecionado na segunda etapa. O painel permite conferir ou voltar e editar o contexto. Alterar o briefing invalida o conteúdo anterior e a exportação pronta, mas preserva o arquivo local e seu prazo original de expiração. O conteúdo da pauta não é persistido no perfil. O modelo usa a descrição fornecida, sem pesquisa jurídica ou consulta à web e sem acesso a laudos, clientes ou a mídia. Campos novos são opcionais para compatibilidade retroativa.
