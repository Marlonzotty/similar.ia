import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../app";
import { resetTestState } from "../../test/test-helpers";

test.beforeEach(() => {
  resetTestState();
});

test("auth login returns token and me resolves authenticated user", async () => {
  const app = createApp();
  await app.ready();

  const loginResponse = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    payload: {
      email: "client@similiaria.local",
      password: "client123"
    }
  });

  assert.equal(loginResponse.statusCode, 200);
  const loginPayload = loginResponse.json();
  assert.equal(loginPayload.user.role, "client");
  assert.equal(typeof loginPayload.session.token, "string");

  const meResponse = await app.inject({
    method: "GET",
    url: "/api/v1/auth/me",
    headers: {
      authorization: `Bearer ${loginPayload.session.token}`
    }
  });

  assert.equal(meResponse.statusCode, 200);
  assert.equal(meResponse.json().user.email, "client@similiaria.local");

  await app.close();
});

test("client search only returns published reports", async () => {
  const app = createApp();
  await app.ready();

  const loginResponse = await app.inject({
    method: "POST",
    url: "/api/v1/auth/login",
    payload: {
      email: "client@similiaria.local",
      password: "client123"
    }
  });

  const token = loginResponse.json().session.token as string;

  const searchResponse = await app.inject({
    method: "POST",
    url: "/api/v1/search",
    headers: {
      authorization: `Bearer ${token}`
    },
    payload: {
      query: "",
      filters: {}
    }
  });

  assert.equal(searchResponse.statusCode, 200);
  const payload = searchResponse.json();
  assert.equal(payload.pagination.total, 1);
  assert.equal(payload.items[0].reportId, "seed-report-1");

  await app.close();
});
