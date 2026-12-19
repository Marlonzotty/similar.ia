# SimilarIA: revisão da interface web

A home apresenta pesquisa de laudos e escritório virtual desde o título. A busca original e seus exemplos continuam levando a `/search?q=...`. O link «Escritório virtual» abre a explicação na própria home: não muda o acesso ao CRM nem cria um atalho que resulte em 404 quando o módulo está desabilitado.

| Ponto | O que encontramos e o que ficou |
| --- | --- |
| 1. Setas | Não havia setas puramente decorativas no recorte. Permanecem as setas nos atalhos do CRM que levam de um cadastro a outra seção. |
| 2. Pontos entre palavras | Trocamos os separadores da busca e do editorial por vírgulas, frases e rótulos. |
| 3. Etiquetas acima de títulos | Removemos o prop editorial que já não era exibido e simplificamos o rótulo redundante no detalhe do laudo. |
| 4. Fundo creme | Faz parte da identidade. Reduzimos a sobreposição de fundos quentes no editorial e conservamos a paleta. |
| 5. Itálico isolado | Não encontrado em títulos ativos. |
| 6. Brilhos | Não encontrados em telas ativas. O módulo 3D decorativo do login já estava desconectado; removemos o código e as dependências sem uso. |
| 7. Cards aninhados | Achatamos os metadados e resultados na ficha; agrupamos formulário, indicadores e lista no editorial por divisórias. |
| 8. Roxo genérico | Não encontrado. Bordô mantido por ser a cor da marca. |
| 9. Numeração decorativa | Não encontrada. Paginação e contagem de créditos continuam. |
| 10. Pontos verdes piscando | Não encontrados. Indicadores e alertas estáticos de estado foram mantidos. |
| 11. Halos desfocados | Não encontrados no hero ativo. |
| 12. Instrument Serif | Não encontrada. Mantida a pilha serifada da marca para títulos. |
| 13. Bordas laterais | Mantidas onde sinalizam confirmação ou orientação de revisão. Divisórias comuns organizam o conteúdo sem codificar estado. |
| 14. Trio repetido de cards | A explicação do escritório usa uma lista, e as métricas reais do editorial usam um grupo simples, sem cartões individuais. |
| 15. Pills redundantes | Retiradas dos campos comuns na ficha; botões editoriais usam cantos discretos. Estado de publicação, filtros e opções de busca continuam claros. |
| 16. «Real» | «Atividade real» passou a «Atividade descrita» na ficha do laudo. |
| 17. Estatísticas | Nenhuma inventada encontrada. Contadores operacionais vêm dos registros; quando indisponíveis, não mostramos zero no lugar. |
| 18. Slogans | Home e descrições do editorial passaram a explicar as tarefas que a pessoa consegue fazer. |
| 19. Fade ao rolar | Não encontrado. As transições de foco/controle e a preferência por movimento reduzido foram preservadas. |
| 20. Dithering | Não encontrado. |

## Escopo e validação

Não foram alteradas as regras de acesso, dados, rotas, custos em créditos, ações de aprovação, upload, download ou publicação. Foram conferidas home, busca, login, cadastro, confirmação, CRM, ficha do laudo, fila editorial, cadastro editorial, detalhe editorial e importações. O ambiente renderiza a lista/tabela editorial em formato de leitura vertical no celular e alinhada por colunas no desktop.

Validação visual local com Chromium e dados fictícios. O primeiro teste também encontrou divergência entre o HTML inicial e a sessão no navegador em páginas editoriais. A sessão local agora é lida após a montagem, sem mudar filtros nem permissões. A configuração do Vercel neste PR desabilita automação só na branch de revisão; não muda a regra de deploy da `main`. A disponibilidade do CRM em produção depende da configuração existente da web e da API, que não foi alterada.
