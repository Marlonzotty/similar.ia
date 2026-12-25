import test from "node:test";
import assert from "node:assert/strict";
import { env } from "../../config/env";
import { createLegalAnalysisResponse, createCatalogThemeResponse } from "./provider";

const originalFetch = globalThis.fetch;
const originalApiKey = env.AI_PROVIDER_API_KEY;

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  env.AI_PROVIDER_API_KEY = originalApiKey;
});

test("responses provider sends the PDF without storing the response", async () => {
  env.AI_PROVIDER_API_KEY = "test-key";
  let requestBody: Record<string, unknown> = {};

  globalThis.fetch = async (_input, init) => {
    requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(
      JSON.stringify({
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: "Análise estruturada" }]
          }
        ],
        usage: { input_tokens: 120, output_tokens: 30 }
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" }
      }
    );
  };

  const result = await createLegalAnalysisResponse({
    instructions: "Instruções jurídicas",
    prompt: "Analise o documento",
    pdf: {
      filename: "laudo.pdf",
      bytes: Buffer.from("%PDF-1.4\nconteudo", "utf8")
    }
  });

  assert.equal(result.content, "Análise estruturada");
  assert.equal(result.usage.inputTokens, 120);
  assert.equal(requestBody?.store, false);

  const input = requestBody?.input as Array<{ role: string; content: unknown }>;
  assert.equal(input[0]?.role, "developer");
  const userContent = input[1]?.content as Array<{ type: string; file_data?: string }>;
  assert.equal(userContent[0]?.type, "input_file");
  assert.match(userContent[0]?.file_data ?? "", /^data:application\/pdf;base64,/u);
});

test("catalogue classifier transmits only allowlisted candidates, caps tokens and disables storage", async () => {
  env.AI_PROVIDER_API_KEY = "test-key";
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.store, false);
    assert.equal(body.max_output_tokens, 160);
    assert.deepEqual(JSON.parse(body.input[1].content), [{ id: "noise", page: 2 }]);
    return new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: '{"principalTheme":"noise"}' }] }] }));
  };
  assert.deepEqual(await createCatalogThemeResponse([{ id: "noise", page: 2 }]), { principalTheme: "noise" });
});
