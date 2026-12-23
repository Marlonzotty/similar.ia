import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../../app";
import { resetTestState } from "../../test/test-helpers";

test("pauta editorial salva, edita, lista e isola os dados de cada conta", async () => {
  resetTestState();
  const app = createApp();
  await app.ready();
  try {
    const login = async (email: string, password: string) => {
      const response = await app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email, password } });
      assert.equal(response.statusCode, 200);
      return { authorization: `Bearer ${response.json().session.token}` };
    };
    const owner = await login("admin@similiaria.local", "admin123");
    const other = await login("client@similiaria.local", "client123");
    const url = "/api/v1/crm/social-posts";
    const created = await app.inject({ method: "POST", url, headers: owner, payload: {
      network: "instagram_tiktok", format: "reels", title: "Pauta fictícia", centralTheme: "Tema de teste",
      scheduledFor: "2027-01-05", status: "nao_iniciada", caption: "Legenda de teste", notes: "Roteiro de teste"
    } });
    assert.equal(created.statusCode, 201);
    const id = created.json().id;
    const before = await app.inject({ method: "GET", url, headers: owner });
    assert.equal(before.json().items[0].scheduledFor, "2027-01-05");
    assert.equal(before.json().items[0].notes, "Roteiro de teste");
    const changed = await app.inject({ method: "PATCH", url: `${url}/${id}`, headers: owner, payload: { scheduledFor: null, status: "a_postar" } });
    assert.equal(changed.statusCode, 200);
    assert.equal(changed.json().scheduledFor, null);
    assert.equal(changed.json().status, "a_postar");
    assert.equal(changed.json().caption, "Legenda de teste");
    assert.equal((await app.inject({ method: "GET", url, headers: other })).json().items.length, 0);
    assert.equal((await app.inject({ method: "PATCH", url: `${url}/${id}`, headers: other, payload: { status: "publicado" } })).statusCode, 404);
    assert.equal((await app.inject({ method: "GET", url })).statusCode, 401);
    const final = await app.inject({ method: "GET", url, headers: owner });
    assert.equal(final.json().items[0].status, "a_postar");
  } finally { await app.close(); }
});
