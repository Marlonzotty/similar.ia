import type {
  CrmAiPrompt,
  CrmClient,
  CrmClientDocument,
  CrmLead,
  CrmMessageTemplate,
  CrmPlaybookStep,
  CrmProcess,
  CrmSocialPost
} from "@similiaria/domain";

type BaseItem = { id: string; createdAt: string; updatedAt: string };

function makeItem<T>(input: T): T & BaseItem {
  const now = new Date().toISOString();
  return { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}

function createCollection<T>(seed: T[] = []) {
  const seedCopy = seed.map((item) => ({ ...item }));
  const items: (T & BaseItem)[] = seedCopy.map(makeItem);

  return {
    list: () => items,
    create: (input: T) => {
      const item = makeItem(input);
      items.unshift(item);
      return item;
    },
    update: (id: string, input: Partial<T>) => {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        return null;
      }
      items[index] = { ...items[index], ...input, updatedAt: new Date().toISOString() };
      return items[index];
    },
    reset: (nextSeed: T[] = []) => {
      items.length = 0;
      items.push(...nextSeed.map((item) => makeItem({ ...item })));
    }
  };
}

// Sementes inspiradas no video de referencia: modelos de mensagens e as etapas
// do "Escritorio inteligente" ja nascem preenchidos para o escritorio adaptar.

const messageTemplateSeed: Array<Omit<CrmMessageTemplate, keyof BaseItem>> = [
  {
    category: "follow_up",
    title: "Follow-up 1 - lembrete de contato",
    content:
      "Oi, {nome}! Tudo bem? Passando para lembrar do nosso contato. Fico a disposicao para qualquer duvida sobre o seu caso."
  },
  {
    category: "follow_up",
    title: "Follow-up 2 - caso ainda sem resposta",
    content:
      "Oi, {nome}! Sei que a correria do dia a dia e grande. Se ainda fizer sentido para voce, posso te explicar os proximos passos do seu caso por aqui mesmo."
  },
  {
    category: "primeiro_contato",
    title: "Primeiro contato com o lead",
    content:
      "Ola, {nome}! Obrigada por entrar em contato. Para eu entender melhor o seu caso, voce pode me contar resumidamente o que aconteceu?"
  },
  {
    category: "pos_reuniao",
    title: "Mensagem de pos-reuniao",
    content:
      "Oi, {nome}! Foi um prazer conversar com voce. Segue o resumo do que combinamos na reuniao e os documentos que preciso para darmos andamento."
  },
  {
    category: "whatsapp_objecao",
    title: "Reativar cliente que sumiu apos perguntar o preco",
    content:
      "Oi, {nome}! Sei que o valor e uma decisao importante. Se quiser, posso detalhar o que esta incluso e as formas de pagamento para voce decidir com calma."
  },
  {
    category: "captacao",
    title: "Mensagem de captacao (indicacao)",
    content:
      "Ola, {nome}! Recebi o seu contato por indicacao e ficarei feliz em ajudar. Quando podemos conversar sobre o seu caso?"
  }
];

const playbookSeed: Array<Omit<CrmPlaybookStep, keyof BaseItem>> = [
  { stage: "primeiro_contato", title: "Primeiro contato", guidance: "Como recepcionar o lead, o que perguntar e o que registrar no CRM no primeiro contato." },
  { stage: "primeira_reuniao", title: "Primeira reuniao", guidance: "Roteiro da primeira reuniao: escuta do caso, alinhamento de expectativas e proximos passos." },
  { stage: "primeira_reuniao_prospeccao", title: "Primeira reuniao de prospeccao", guidance: "Roteiro para reunioes de prospeccao ativa de novos clientes." },
  { stage: "pos_contratacao", title: "Pos contratacao / inicio do processo", guidance: "Checklist do que acontece logo apos a contratacao: documentos, procuracao e protocolo inicial." },
  { stage: "acompanhamento_processo", title: "Acompanhamento do processo", guidance: "Rotina de acompanhamento: prazos, atualizacoes ao cliente e registro no CRM." },
  { stage: "audiencia_instrucao", title: "Audiencia e fase de instrucao", guidance: "Preparacao do cliente e dos documentos para audiencias e fase de instrucao." },
  { stage: "sentenca_encerramento", title: "Sentenca / Encerramento", guidance: "Comunicacao da sentenca ao cliente e passos de encerramento do caso." },
  { stage: "pos_venda", title: "Pos venda", guidance: "Relacionamento apos o encerramento: satisfacao, indicacoes e novas demandas." },
  { stage: "mensagens_captacao", title: "Mensagens de captacao", guidance: "Modelos e orientacoes das mensagens usadas para captar novos clientes." },
  { stage: "remarketing", title: "Remarketing", guidance: "Como reabordar leads antigos e clientes inativos sem parecer insistente." }
];

const leads = createCollection<Omit<CrmLead, keyof BaseItem>>();
const clients = createCollection<Omit<CrmClient, keyof BaseItem>>();
const processes = createCollection<Omit<CrmProcess, keyof BaseItem>>();
const clientDocuments = createCollection<Omit<CrmClientDocument, keyof BaseItem>>();
const messageTemplates = createCollection<Omit<CrmMessageTemplate, keyof BaseItem>>(messageTemplateSeed);
const socialPosts = createCollection<Omit<CrmSocialPost, keyof BaseItem>>();
const aiPrompts = createCollection<Omit<CrmAiPrompt, keyof BaseItem>>();
const playbookSteps = createCollection<Omit<CrmPlaybookStep, keyof BaseItem>>(playbookSeed);

export const crmCollections = {
  leads,
  clients,
  processes,
  clientDocuments,
  messageTemplates,
  socialPosts,
  aiPrompts,
  playbookSteps
};

export function resetCrmStore() {
  leads.reset();
  clients.reset();
  processes.reset();
  clientDocuments.reset();
  messageTemplates.reset(messageTemplateSeed);
  socialPosts.reset();
  aiPrompts.reset();
  playbookSteps.reset(playbookSeed);
}
