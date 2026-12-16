import test from "node:test";
import assert from "node:assert/strict";
import { getCreditBalance, grantCredits } from "./modules/credits/repository";
import { createApp } from "./app";
import { resetTestState } from "./test/test-helpers";

test.beforeEach(() => {
  resetTestState();
});

async function login(app: ReturnType<typeof createApp>, email: string, password: string) {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    payload: { email, password }
  });

  assert.equal(response.statusCode, 200);
  return response.json().session.token as string;
}

test("admin publishes a new report and client can find and open it", async () => {
  const app = createApp();
  await app.ready();

  const adminToken = await login(app, "admin@similiaria.local", "admin123");
  const clientToken = await login(app, "client@similiaria.local", "client123");

  const createResponse = await app.inject({
    method: "POST",
    url: "/api/v1/admin/reports",
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      title: "Laudo de poeira mineral em construcao",
      jobTitle: "Pedreiro",
      cboCode: "7152-10",
      cnaeCode: "41.20-4-00",
      stateCode: "MG",
      regionCode: "sudeste",
      workActivity: "Atuacao em obra com exposicao a poeira e ruido.",
      documentYear: 2025,
      documentType: "laudo",
      thesisType: "insalubridade",
      sourceName: "Base interna",
      technicalSummary: "Exposicao ocupacional relevante a poeira mineral.",
      conclusionText: "Ha indicios de insalubridade conforme o laudo.",
      harmfulAgentIds: ["noise"],
      isSensitive: false,
      hasPersonalData: false,
      anonymizationStatus: "sanitized"
    }
  });

  assert.equal(createResponse.statusCode, 201);
  const reportId = createResponse.json().id as string;
  const pdfBytes = Buffer.from("%PDF-1.4\nSimilarIA test document\n%%EOF", "utf8");

  const uploadResponse = await app.inject({
    method: "POST",
    url: `/api/v1/admin/reports/${reportId}/file`,
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      filename: "laudo-poeira.pdf",
      mimeType: "application/pdf",
      sizeBytes: pdfBytes.byteLength,
      contentBase64: `data:application/pdf;base64,${pdfBytes.toString("base64")}`
    }
  });

  assert.equal(uploadResponse.statusCode, 201);

  const submitReviewResponse = await app.inject({
    method: "POST",
    url: `/api/v1/admin/reports/${reportId}/submit-review`,
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      note: "Pronto para revisao."
    }
  });

  assert.equal(submitReviewResponse.statusCode, 200);
  assert.equal(submitReviewResponse.json().status, "pending_review");

  const approveResponse = await app.inject({
    method: "POST",
    url: `/api/v1/admin/reports/${reportId}/approve`,
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      note: "Aprovado."
    }
  });

  assert.equal(approveResponse.statusCode, 200);
  assert.equal(approveResponse.json().status, "approved");

  const publishResponse = await app.inject({
    method: "POST",
    url: `/api/v1/admin/reports/${reportId}/publish`,
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      note: "Publicado."
    }
  });

  assert.equal(publishResponse.statusCode, 200);
  assert.equal(publishResponse.json().status, "published");

  const searchResponse = await app.inject({
    method: "POST",
    url: "/api/v1/search",
    headers: {
      authorization: `Bearer ${clientToken}`
    },
    payload: {
      query: "poeira mineral construcao",
      filters: {}
    }
  });

  assert.equal(searchResponse.statusCode, 200);
  assert.equal(searchResponse.json().items.some((item: { reportId: string }) => item.reportId === reportId), true);

  const clientHeaders = { authorization: `Bearer ${clientToken}` };
  const deniedDownload = await app.inject({ method: "GET", url: `/api/v1/reports/${reportId}/download`, headers: clientHeaders });
  assert.equal(deniedDownload.statusCode, 403);
  const editorialList = await app.inject({ method: "GET", url: "/api/v1/admin/raw-reports", headers: clientHeaders });
  assert.equal(editorialList.statusCode, 403);
  const editorialDownload = await app.inject({ method: "GET", url: `/api/v1/admin/raw-reports/${crypto.randomUUID()}/file`, headers: clientHeaders });
  assert.equal(editorialDownload.statusCode, 403);
  await grantCredits("seed-client", 20);

  const detailResponse = await app.inject({
    method: "GET",
    url: `/api/v1/reports/${reportId}`,
    headers: {
      authorization: `Bearer ${clientToken}`
    }
  });

  assert.equal(detailResponse.statusCode, 200);
  assert.equal(detailResponse.json().id, reportId);

  const balanceAfterOpen = await getCreditBalance("seed-client");
  const downloadResponse = await app.inject({
    method: "GET",
    url: `/api/v1/reports/${reportId}/download`,
    headers: {
      authorization: `Bearer ${clientToken}`
    }
  });

  assert.equal(downloadResponse.statusCode, 200);
  assert.deepEqual(downloadResponse.rawPayload, pdfBytes);
  assert.equal(await getCreditBalance("seed-client"), balanceAfterOpen);

  const metricsResponse = await app.inject({
    method: "GET",
    url: "/api/v1/metrics"
  });

  assert.equal(metricsResponse.statusCode, 200);
  assert.equal(metricsResponse.json().counters["search.executed"] >= 1, true);

  await app.close();
});
