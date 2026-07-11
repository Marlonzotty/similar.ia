import test from "node:test";
import assert from "node:assert/strict";
import { env } from "../../config/env";
import { resetReportsStore } from "../reports/store";
import { resetSearchEmbeddingCache, searchReportsService } from "./service";

const originalFetch = globalThis.fetch;
const originalApiKey = env.AI_PROVIDER_API_KEY;

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  env.AI_PROVIDER_API_KEY = originalApiKey;
  resetReportsStore();
  resetSearchEmbeddingCache();
});

test("semantic search ranks reports using provider embeddings", async () => {
  env.AI_PROVIDER_API_KEY = "test-key";
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { input: string[] };
    const data = body.input.map((_value, index) => ({
      index,
      embedding: index <= 1 ? [1, 0] : [0, 1]
    }));

    return new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  const response = await searchReportsService(
    { query: "exposição a ruído", filters: {} },
    { role: "reviewer" }
  );

  assert.equal(response.strategy, "semantic");
  assert.equal(response.items[0]?.reportId, "seed-report-1");
  assert.equal(response.items[0]?.explanation.matchedFields.includes("semanticSimilarity"), true);
});
