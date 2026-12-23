# Biblioteca de prompts jurídicos

A área Prompts de IA do CRM reúne nove modelos em português, adaptados de forma independente para a advocacia brasileira, e os modelos personalizados já gravados em `crm_ai_prompts`. O fluxo de consulta, preenchimento, prévia e cópia acontece no navegador; não chama a API de IA e não envia dados para terceiros. Favoritos guardam apenas identificadores de modelos no navegador, separados por conta.

## Referência e adaptação

Referência escolhida: [Anthropic — Claude for Legal](https://github.com/anthropics/claude-for-legal/tree/4a6c651889c97cc9140580363c73e0eb17379c2b), código aberto Apache-2.0. O catálogo contém textos próprios em português; não executa, instala ou incorpora os plugins originais, conectores, arquivos de configuração ou agentes externos e não depende de Claude. Os links ao conteúdo original estão disponíveis nas prévias dos modelos.

| Tarefa | Skill de referência | Adaptação |
| --- | --- | --- |
| Atendimento | legal-clinic/client-intake, client-letter | Triagem e comunicação editável; sem envio |
| Pesquisa e estratégia | litigation-legal/chronology; legal-clinic/research-start, memo | Cronologia com origem, roteiro de verificação e questões abertas |
| Previdenciário | legal-clinic/memo | Organização de períodos e evidências (CNIS, PPP, LTCAT); sem decisão ou cálculo de benefício |
| Trabalhista | legal-clinic/draft | Peça preliminar sem cálculos automáticos |
| Civil e consumidor | litigation-legal/brief-section-drafter | Estrutura de peça com fatos fornecidos e checklist |
| Contratos | commercial-legal/vendor-agreement-review | Matriz de pontos de atenção e sugestões; sem decisão/negociação |

Os modelos incorporam orientação de escopo brasileiro, não copiam regras ou precedentes estrangeiros, exigem verificação das referências e deixam decisões finais com o profissional. O [guia de prompts jurídicos da OAB-RJ](https://oabrj.org.br/sites/default/files/ebook_cia-_legal_prompt_engineer.pdf) é leitura complementar.

## Uso e privacidade

- Escolha por categoria/busca ou favoritos. Use `{{campo}}` para criar variáveis nos modelos personalizados; campos repetidos são preenchidos uma vez. A cópia fica indisponível enquanto houver algum campo vazio.
- Use fatos anonimizados. O preenchimento é transitório: não vai para armazenamento local nem para o banco. Ao sair da prévia, os valores são descartados.
- Salvar como meu modelo copia apenas o template original para o formulário de criação. O usuário revisa e confirma manualmente a gravação; o backend existente armazena o modelo na conta autenticada. Não cole informações pessoais no formulário de modelo.
- A área não pesquisa tribunais, produz decisões, executa modelos, publica ou envia mensagens. Ao copiar para outra ferramenta de IA, cabe ao usuário escolher um destino autorizado e conferir as políticas de sigilo e tratamento de dados.
- Sem migração, instalação de dependências ou alteração de rotas da API.
