import { env } from "../../config/env";

type ResponseTextPart = {
  type?: string;
  text?: string;
};

type ResponsesApiPayload = {
  output?: Array<{
    type?: string;
    content?: ResponseTextPart[];
  }>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
};

type EmbeddingsApiPayload = {
  data?: Array<{
    index?: number;
    embedding?: number[];
  }>;
};

async function requestOpenAI<T>(path: string, body: unknown): Promise<T> {
  if (!env.AI_PROVIDER_API_KEY) {
    throw new Error("AI provider API key is not configured");
  }

  const response = await fetch(`https://api.openai.com/v1${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.AI_PROVIDER_API_KEY}`,
      "content-type": "application/json"
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(env.AI_PROVIDER_TIMEOUT_MS)
  });

  if (!response.ok) {
    throw new Error(`AI provider request failed with status ${response.status}`);
  }

  return (await response.json()) as T;
}

function extractOutputText(payload: ResponsesApiPayload) {
  return (payload.output ?? [])
    .filter((item) => item.type === "message")
    .flatMap((item) => item.content ?? [])
    .filter((part) => part.type === "output_text" && typeof part.text === "string")
    .map((part) => part.text?.trim() ?? "")
    .filter(Boolean)
    .join("\n\n");
}

export function isAiProviderConfigured() {
  return Boolean(env.AI_PROVIDER_API_KEY);
}

export async function createLegalAnalysisResponse(input: {
  instructions: string;
  prompt: string;
  pdf?: {
    filename: string;
    bytes: Buffer;
  } | null;
}) {
  const content: Array<Record<string, unknown>> = [];

  if (input.pdf) {
    content.push({
      type: "input_file",
      filename: input.pdf.filename,
      file_data: `data:application/pdf;base64,${input.pdf.bytes.toString("base64")}`,
      detail: "high"
    });
  }

  content.push({
    type: "input_text",
    text: input.prompt
  });

  const payload = await requestOpenAI<ResponsesApiPayload>("/responses", {
    model: env.AI_PROVIDER_MODEL,
    store: false,
    input: [
      {
        role: "developer",
        content: input.instructions
      },
      {
        role: "user",
        content
      }
    ],
    max_output_tokens: 12_000
  });
  const contentText = extractOutputText(payload);

  if (!contentText) {
    throw new Error("AI provider returned an empty analysis");
  }

  return {
    content: contentText,
    usage: {
      inputTokens: payload.usage?.input_tokens ?? null,
      outputTokens: payload.usage?.output_tokens ?? null,
      model: env.AI_PROVIDER_MODEL
    }
  };
}

export async function createEmbeddings(inputs: string[]) {
  if (inputs.length === 0) {
    return [];
  }

  const payload = await requestOpenAI<EmbeddingsApiPayload>("/embeddings", {
    model: env.AI_PROVIDER_EMBEDDING_MODEL,
    input: inputs,
    encoding_format: "float"
  });
  const ordered = [...(payload.data ?? [])].sort((left, right) => (left.index ?? 0) - (right.index ?? 0));

  if (ordered.length !== inputs.length || ordered.some((item) => !Array.isArray(item.embedding))) {
    throw new Error("AI provider returned invalid embeddings");
  }

  return ordered.map((item) => item.embedding as number[]);
}

// Text-only editorial requests: never receive files or user/CRM records.
export async function createEditorialJsonResponse(instructions: string, prompt: string, task: "hooks" | "caption") {
  const payload = await requestOpenAI<ResponsesApiPayload>("/responses", {
    model: env.REELS_AI_MODEL,
    ...(env.REELS_AI_MODEL === "gpt-6-luna" ? { reasoning: { effort: "none" } } : {}),
    store: false,
    input: [
      { role: "developer", content: instructions },
      { role: "user", content: [{ type: "input_text", text: prompt }] }
    ],
    // Short editorial output; cap per task is owned by the server.
    max_output_tokens: task === "hooks" ? 100 : 400
  });
  const text = extractOutputText(payload);
  if (!text) throw new Error("Empty editorial response");
  return JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi, ""));
}

// Catalogue classification receives only coarse OCR-derived, allowlisted topics and page numbers.
// No original file, process text, names, job identifiers or free-form model text are passed through.
export async function createCatalogThemeResponse(candidates: Array<{ id: string; page: number | null }>) {
  if (env.AI_PROVIDER_FORCE_FAILURE) throw new Error("AI provider failure simulated");
  const payload = await requestOpenAI<ResponsesApiPayload>("/responses", {
    model: env.AI_PROVIDER_MODEL,
    ...(env.AI_PROVIDER_MODEL === "gpt-6-luna" ? { reasoning: { effort: "none" } } : {}),
    store: false,
    input: [
      {
        role: "developer",
        content: "Classifique uma prévia de laudo ocupacional. Receberá unicamente temas encontrados pelo OCR, com a página da primeira menção. Se houver evidência insuficiente para destacar um tema representativo, retorne null. Não deduza exposição, códigos ou conclusão. Retorne somente JSON {\"principalTheme\": ID de um tema fornecido ou null}."
      },
      { role: "user", content: JSON.stringify(candidates) }
    ],
    max_output_tokens: 160
  });
  const output = extractOutputText(payload);
  if (!output) throw new Error("Empty catalogue classification");
  return JSON.parse(output.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi, "")) as unknown;
}
