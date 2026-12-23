import type { CrmItem } from "../../lib/api-client";

export const promptCategories = {
  atendimento: "Atendimento",
  pesquisa: "Pesquisa e estratégia",
  previdenciario: "Previdenciário",
  trabalhista: "Trabalhista",
  civil: "Civil e consumidor",
  contratos: "Contratos",
  personalizados: "Meus modelos"
} as const;
export type PromptCategory = keyof typeof promptCategories;

export type LegalPrompt = {
  id: string;
  category: PromptCategory;
  title: string;
  purpose: string;
  content: string;
  source?: string;
  savedItem?: CrmItem;
};

const review = "Trabalhe no contexto do Direito brasileiro. Use apenas os fatos fornecidos; se faltarem informações, sinalize [PENDÊNCIA]. Diferencie relato, prova e hipótese. Não invente normas, julgados, números de processos, datas ou citações. Indique o que deve ser verificado em fontes oficiais. Não apresente o resultado como conclusão definitiva; entregue um rascunho para revisão por advogado habilitado.";
const sourceBase = "https://github.com/anthropics/claude-for-legal/blob/4a6c651889c97cc9140580363c73e0eb17379c2b/";
const preset = (id: string, category: PromptCategory, title: string, purpose: string, source: string, content: string): LegalPrompt =>
  ({ id: "modelo:" + id, category, title, purpose, source: sourceBase + source + "/SKILL.md", content: review + "\n\n" + content });

export const legalPrompts: readonly LegalPrompt[] = [
  preset("intake", "atendimento", "Organizar atendimento inicial", "Transforme notas em ficha de triagem e próximos passos.", "legal-clinic/skills/client-intake",
    "Área e foro, se conhecidos: {{area_e_foro}}\nRelato anonimizado: {{relato}}\nDocumentos apresentados: {{documentos}}\n\nOrganize a ficha com demanda, cronologia breve, documentos recebidos e pendentes, perguntas para a próxima reunião e pontos que o advogado precisa conferir. Sinalize potenciais conflitos sem decidir a contratação."),
  preset("letter", "atendimento", "Preparar mensagem ao cliente", "Rascunhe uma atualização ou solicitação documental.", "legal-clinic/skills/client-letter",
    "Objetivo da mensagem: {{objetivo}}\nInformações confirmadas: {{informacoes}}\nTom e canal: {{tom_e_canal}}\n\nCrie uma mensagem concisa, respeitosa e em linguagem acessível. Não prometa resultados nem prazos não confirmados. Separe dúvidas internas da versão destinada ao cliente. Não envie a mensagem."),
  preset("chronology", "pesquisa", "Montar cronologia do caso", "Consolide fatos, datas, fontes e lacunas.", "litigation-legal/skills/chronology",
    "Fatos e documentos anonimizados: {{fatos_e_documentos}}\nQuestão em análise: {{questao}}\n\nMonte uma tabela de data, evento, fonte (documento/página quando disponível), grau de confirmação e pendência. Não deduza datas ausentes; liste contradições e perguntas de validação."),
  preset("research", "pesquisa", "Planejar pesquisa jurisprudencial", "Defina questões, termos e roteiro de pesquisa oficial.", "legal-clinic/skills/research-start",
    "Questão jurídica: {{questao}}\nÁrea, tribunal e recorte temporal: {{recorte}}\nFontes já consultadas: {{fontes}}\n\nProponha termos de busca, legislação e temas de jurisprudência a verificar nos portais oficiais pertinentes. Separe as fontes fornecidas das sugestões ainda não verificadas. Não apresente referências inventadas como resultados pesquisados."),
  preset("memo", "pesquisa", "Estruturar análise de tese", "Mapeie fatos e argumentos favoráveis e contrários.", "legal-clinic/skills/memo",
    "Questão jurídica e jurisdição: {{questao}}\nFatos e provas disponíveis: {{fatos_e_provas}}\nNormas e precedentes conferidos: {{fontes}}\n\nEstruture por questão, regra a verificar, fatos relevantes e aplicação a desenvolver. Liste forças, fragilidades e lacunas de pesquisa. Deixe a conclusão para o advogado."),
  preset("benefit", "previdenciario", "Revisar documentos previdenciários", "Organize os requisitos a conferir e lacunas documentais.", "legal-clinic/skills/memo",
    "Benefício pretendido: {{beneficio}}\nPeríodos e fatos anonimizados: {{periodos}}\nDocumentação (CNIS, PPP, LTCAT, laudos ou outras provas): {{documentos}}\n\nOrganize evidências por período, documento, informação relevante, divergência e pendência. Liste requisitos normativos a conferir conforme datas e fontes vigentes. Não calcule direito adquirido ou concessão automaticamente; indique os pontos que exigem análise profissional."),
  preset("labor", "trabalhista", "Organizar reclamação ou defesa trabalhista", "Estruture fatos, pedidos e evidências sem calcular verbas.", "legal-clinic/skills/draft",
    "Posição da parte e fase: {{posicao_e_fase}}\nFatos e documentos anonimizados: {{fatos_e_documentos}}\nPedidos ou pontos de defesa: {{pedidos}}\n\nElabore estrutura preliminar com fatos, controvérsias, prova de cada ponto, pedidos/defesas a revisar e pendências. Não invente valores, datas, fundamento legal ou prazo; a revisão e os cálculos pertencem ao profissional."),
  preset("civil", "civil", "Preparar minuta de peça cível", "Gere uma estrutura preliminar coerente com os fatos e a prova.", "litigation-legal/skills/brief-section-drafter",
    "Tipo de peça, fase e juízo: {{tipo_e_juizo}}\nFatos e provas anonimizados: {{fatos_e_provas}}\nTese e pedidos pretendidos: {{tese_e_pedidos}}\n\nProponha minuta estrutural com síntese dos fatos, pontos controvertidos, fundamentos fornecidos, pedidos e checklist de anexos/conferência. Identifique lacunas e não preencha fatos, citações, valores ou prazos ausentes."),
  preset("contract", "contratos", "Revisar cláusulas contratuais", "Compare o contrato ao objetivo e sinalize riscos para revisão.", "commercial-legal/skills/vendor-agreement-review",
    "Posição do cliente e objetivo: {{posicao_e_objetivo}}\nCláusulas anonimizadas: {{clausulas}}\nCritérios ou política do escritório: {{criterios}}\n\nMonte tabela com cláusula, ponto de atenção, possível impacto, sugestão de redação alternativa e questões a confirmar. Identifique cláusulas e documentos que não foram disponibilizados. Não presuma a validade jurídica nem envie contrapropostas.")
];

export function savedPrompt(item: CrmItem): LegalPrompt {
  return { id: "salvo:" + item.id, category: "personalizados", title: String(item.title ?? ""), purpose: String(item.purpose ?? ""), content: String(item.content ?? ""), savedItem: item };
}

const variablesPattern = () => /\{\{([a-zA-Z][a-zA-Z0-9_]{0,59})\}\}/g;
export function promptVariables(content: string) {
  return [...new Set(Array.from(content.matchAll(variablesPattern()), (match) => match[1]))];
}
export function promptPreview(content: string, values: Readonly<Record<string, string>>) {
  const lookup = (key: string) => Object.hasOwn(values, key) ? values[key].trim() : "";
  const missing = promptVariables(content).filter((key) => !lookup(key));
  const text = content.replace(variablesPattern(), (token, key: string) => lookup(key) || token);
  return { text, missing, ready: Boolean(text.trim()) && missing.length === 0 };
}
function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
}
export function matchesPrompt(prompt: LegalPrompt, query: string) {
  const haystack = normalize([prompt.title, prompt.purpose, promptCategories[prompt.category], prompt.content].join(" "));
  return normalize(query).trim().split(/\s+/).every((part) => haystack.includes(part));
}
