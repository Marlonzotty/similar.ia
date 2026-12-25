import type { CrmPlaybookStage } from "@similiaria/domain";

const upstream = "https://github.com/anthropics/claude-for-legal/blob/4a6c651889c97cc9140580363c73e0eb17379c2b/";
type Task = { role: string; text: string };
export type OfficeRoutine = {
  stage: CrmPlaybookStage; title: string; objective: string; output: string; exception: string;
  tasks: Task[]; source: string; module: "leads" | "clients" | "processes" | "documents" | "message-templates" | "social-posts";
};
const task = (role: string, text: string): Task => ({ role, text });
export const officeRoutines: readonly OfficeRoutine[] = [
  {
    stage: "primeiro_contato", title: "Primeiro contato", objective: "Entender a demanda sem prometer resultado e registrar o retorno.",
    output: "Contato registrado, área inicial e próximo retorno definidos.", exception: "Urgência, conflito de interesses ou risco de prazo: encaminhar ao advogado antes de avançar.",
    tasks: [task("Atendimento", "Registrar origem, canal de contato autorizado e demanda nas palavras da pessoa."), task("Atendimento", "Pedir apenas informações essenciais e identificar documentos já disponíveis."), task("Advogado", "Conferir conflitos e urgência; decidir se é necessário atendimento prioritário."), task("Atendimento", "Registrar próximo contato, responsável e data acordada.")],
    source: "legal-clinic/skills/client-intake/SKILL.md", module: "leads"
  },
  {
    stage: "primeira_reuniao", title: "Primeira reunião", objective: "Organizar fatos, documentos, dúvidas e próximos passos do atendimento.",
    output: "Resumo revisado, pendências documentais e retorno acordado.", exception: "Não emitir conclusão sem documentação suficiente; questões jurídicas ficam com o advogado.",
    tasks: [task("Atendimento", "Confirmar horário e canal da reunião; solicitar documentos pertinentes por meio seguro."), task("Advogado", "Ouvir e organizar cronologia, pedidos, evidências e lacunas; separar alegações de fatos confirmados."), task("Advogado", "Explicar escopo e possibilidades sem garantia de resultado."), task("Atendimento", "Registrar resumo, pendências e próximo retorno no cadastro.")],
    source: "legal-clinic/skills/client-intake/SKILL.md", module: "clients"
  },
  {
    stage: "primeira_reuniao_prospeccao", title: "Reunião de prospecção", objective: "Qualificar um contato interessado antes de decidir pelo atendimento.",
    output: "Demanda qualificada e resposta ou encaminhamento registrados.", exception: "Sem interesse, autorização de contato ou compatibilidade, não insistir nem prometer contratação.",
    tasks: [task("Atendimento", "Confirmar que a pessoa solicitou ou autorizou a conversa."), task("Advogado", "Entender a necessidade, avaliar conflito e limites de atuação."), task("Advogado", "Apresentar escopo e condições de atendimento de forma transparente, sem promessa de resultado."), task("Atendimento", "Registrar decisão, retorno acordado ou preferência de não receber contatos.")],
    source: "legal-clinic/skills/client-intake/SKILL.md", module: "leads"
  },
  {
    stage: "pos_contratacao", title: "Pós-contratação e início", objective: "Preparar a abertura organizada do caso e sua documentação.",
    output: "Cliente, documentos, processo e responsável registrados; início revisado.", exception: "Pendente de contratação, procuração, conflito ou documento essencial: informar o responsável antes de protocolar.",
    tasks: [task("Advogado", "Conferir escopo contratado, autorizações e conflito de interesses."), task("Atendimento", "Registrar cliente e checklist de documentos faltantes; manter documentos privados."), task("Advogado", "Definir estratégia inicial e conferir datas relevantes na fonte oficial."), task("Equipe jurídica", "Vincular documentos e processo ao cliente pelo ID; registrar responsável e próxima ação."), task("Advogado", "Revisar peças antes do protocolo e guardar comprovante quando efetivamente realizado.")],
    source: "litigation-legal/skills/matter-intake/SKILL.md", module: "documents"
  },
  {
    stage: "acompanhamento_processo", title: "Acompanhamento do processo", objective: "Manter situação, prazos e comunicação atualizados durante o caso.",
    output: "Movimentação, próxima ação, fonte do prazo e responsável conferidos.", exception: "Prazo incerto, vencido, divergência ou ausência de responsável: escalar imediatamente. Não calcular prazo automático.",
    tasks: [task("Equipe jurídica", "Conferir a movimentação na fonte oficial e registrar data e referência."), task("Advogado", "Validar o prazo aplicável e a data final; indicar o responsável."), task("Equipe jurídica", "Registrar providência pendente e acompanhar o cumprimento; guardar comprovante quando houver."), task("Atendimento", "Preparar atualização objetiva para o cliente, revisada quando houver orientação jurídica."), task("Responsável", "Conferir se o CRM reflete a próxima ação e a data acordada.")],
    source: "legal-clinic/skills/deadlines/SKILL.md", module: "processes"
  },
  {
    stage: "audiencia_instrucao", title: "Audiência e instrução", objective: "Preparar os materiais e a logística para a fase de instrução.",
    output: "Audiência confirmada, documentos revisados e registro posterior efetuado.", exception: "Intimação contraditória, ausência de documento ou testemunha: encaminhar ao advogado para avaliação.",
    tasks: [task("Equipe jurídica", "Conferir data, horário, modalidade e local na comunicação oficial."), task("Advogado", "Revisar fatos controvertidos, documentos e pontos de esclarecimento; não orientar depoimento falso."), task("Atendimento", "Confirmar instruções práticas com cliente e participantes autorizados."), task("Advogado", "Conferir necessidades de acessibilidade e questões pendentes."), task("Equipe jurídica", "Após a audiência, registrar resultado observado, ata e próximas providências.")],
    source: "litigation-legal/skills/deposition-prep/SKILL.md", module: "processes"
  },
  {
    stage: "sentenca_encerramento", title: "Sentença e encerramento", objective: "Registrar a decisão e os próximos passos sem encerrar casos prematuramente.",
    output: "Decisão, revisão jurídica, comunicação e pendências registradas.", exception: "Possibilidade recursal, execução, obrigação ou honorário pendente: não marcar o caso como encerrado automaticamente.",
    tasks: [task("Equipe jurídica", "Registrar decisão e fonte; distinguir publicação, ciência e data relevante."), task("Advogado", "Analisar fundamentos, efeitos e eventuais providências ou prazos na fonte oficial."), task("Advogado", "Preparar explicação clara ao cliente e alinhar a decisão sobre próximos passos."), task("Equipe jurídica", "Conferir pendências, comprovantes e documentos antes de atualizar o status."), task("Responsável", "Registrar resultado, data e lições, preservando o histórico do caso.")],
    source: "litigation-legal/skills/matter-close/SKILL.md", module: "processes"
  },
  {
    stage: "pos_venda", title: "Pós-venda", objective: "Acompanhar o cliente após a entrega e verificar se há alguma pendência.",
    output: "Entrega confirmada, retorno registrado e preferências de contato respeitadas.", exception: "Demanda jurídica nova exige avaliação própria; não pressupor autorização para oferta ou divulgação.",
    tasks: [task("Atendimento", "Confirmar recebimento dos documentos e esclarecimentos acordados."), task("Advogado", "Conferir se alguma obrigação, prazo ou providência permanece aberta."), task("Atendimento", "Solicitar feedback voluntário por canal autorizado, sem exposição de dados do caso."), task("Responsável", "Registrar retorno e encaminhar eventual nova demanda para avaliação.")],
    source: "legal-clinic/skills/client-letter/SKILL.md", module: "message-templates"
  },
  {
    stage: "mensagens_captacao", title: "Mensagens de captação", objective: "Preparar comunicações informativas, claras e revisadas.",
    output: "Rascunho revisado e pronto apenas para envio manual autorizado.", exception: "Ausência de autorização, publicidade inadequada, promessa de resultado ou dados pessoais: não enviar.",
    tasks: [task("Comunicação", "Definir público, finalidade informativa e canal pretendido."), task("Comunicação", "Preparar rascunho claro, sem promessa de êxito, pressão ou divulgação de casos identificáveis."), task("Advogado", "Revisar o conteúdo conforme as regras profissionais aplicáveis e o contexto."), task("Responsável", "Conferir a autorização e decidir manualmente se deve enviar.")],
    source: "legal-clinic/skills/client-letter/SKILL.md", module: "message-templates"
  },
  {
    stage: "remarketing", title: "Remarketing", objective: "Planejar conteúdo útil e eventual retorno solicitado, sem contatos insistentes.",
    output: "Pauta e rascunho revisados; preferências registradas.", exception: "Pedido de descadastro, ausência de autorização, sigilo ou conteúdo que promete resultado: interromper o contato.",
    tasks: [task("Comunicação", "Revisar a finalidade e as preferências de contato; separar conteúdo informativo de dados de clientes."), task("Comunicação", "Preparar uma pauta educativa ou resposta a interesse já manifestado."), task("Advogado", "Revisar linguagem, sigilo e limites profissionais antes de divulgar."), task("Responsável", "Registrar a ação planejada, sem publicação nem envio automático.")],
    source: "legal-clinic/skills/client-letter/SKILL.md", module: "social-posts"
  }
];

export function routineSource(routine: OfficeRoutine) { return upstream + routine.source; }

export function routineGuidance(routine: OfficeRoutine, checked: ReadonlySet<number> = new Set()): string {
  return [
    routine.objective, "", "Checklist (responsáveis sugeridos):",
    ...routine.tasks.map(({ role, text }, index) => `- [${checked.has(index) ? "x" : " "}] ${role}: ${text}`),
    "", "Entrega esperada: " + routine.output, "", "Exceções e encaminhamento: " + routine.exception,
    "", "Modelo adaptado de Claude for Legal: " + routineSource(routine)
  ].join("\n");
}
