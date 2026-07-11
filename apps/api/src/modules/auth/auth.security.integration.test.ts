import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../app";
import { queryDatabase } from "../../db/client";
import { resetTestState } from "../../test/test-helpers";
import { SESSION_TTL_MS } from "./store";

async function removeUser(userId: string | undefined) {
  if (!userId) {
    return;
  }

  await queryDatabase("DELETE FROM credit_wallets WHERE user_id = $1", [userId]);
  await queryDatabase("DELETE FROM credit_transactions WHERE user_id = $1", [userId]);
  await queryDatabase("DELETE FROM user_laud_access WHERE user_id = $1", [userId]);
  await queryDatabase("DELETE FROM app_users WHERE id = $1", [userId]);
}

test.beforeEach(() => {
  resetTestState();
});

test("signup creates a common user and returns a session while email validation is disabled", async () => {
  const app = createApp();
  await app.ready();
  let userId: string | undefined;

  try {
    const email = `security-${Date.now()}@gmail.com`;
    const signupResponse = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: {
        name: "Usuário de Segurança",
        email,
        password: "senha-segura-123"
      }
    });

    assert.equal(signupResponse.statusCode, 201);
    const payload = signupResponse.json();
    userId = payload.user.id;
    assert.ok(userId);
    assert.equal(payload.user.emailVerified, false);
    assert.match(payload.session.token, /^[a-f0-9]{64}$/);

    const meResponse = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${payload.session.token}` }
    });

    assert.equal(meResponse.statusCode, 200);
    assert.equal(meResponse.json().user.id, userId);
    assert.equal(meResponse.json().user.emailVerified, false);

    const stored = await queryDatabase<{ email_verified: boolean; email_verified_at: string | null }>(
      "SELECT email_verified, email_verified_at FROM app_users WHERE id = $1",
      [userId]
    );
    assert.equal(stored.rows[0]?.email_verified, false);
    assert.equal(stored.rows[0]?.email_verified_at, null);
  } finally {
    await removeUser(userId);
    await app.close();
  }
});

test("Bearer session is valid for eight hours and expires afterwards", async () => {
  const app = createApp();
  await app.ready();
  const originalNow = Date.now;

  try {
    const loginResponse = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: {
        email: "client@similiaria.local",
        password: "client123"
      }
    });
    const token = loginResponse.json().session.token as string;

    const validResponse = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(validResponse.statusCode, 200);
    assert.equal(SESSION_TTL_MS, 8 * 60 * 60 * 1000);

    const createdAt = originalNow();
    Date.now = () => createdAt + SESSION_TTL_MS + 1;

    const expiredResponse = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` }
    });
    assert.equal(expiredResponse.statusCode, 401);
  } finally {
    Date.now = originalNow;
    await app.close();
  }
});

test("changing password requires the current password and invalidates old sessions", async () => {
  const app = createApp();
  await app.ready();
  let userId: string | undefined;

  try {
    const email = `password-${Date.now()}@gmail.com`;
    const signupResponse = await app.inject({
      method: "POST",
      url: "/api/v1/auth/signup",
      payload: {
        name: "Usuário da Senha",
        email,
        password: "senha-antiga-123"
      }
    });
    assert.equal(signupResponse.statusCode, 201);
    const signupPayload = signupResponse.json();
    userId = signupPayload.user.id;
    assert.ok(userId);
    const firstToken = signupPayload.session.token as string;

    const secondLogin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email, password: "senha-antiga-123" }
    });
    const secondToken = secondLogin.json().session.token as string;

    const wrongPassword = await app.inject({
      method: "POST",
      url: "/api/v1/auth/change-password",
      headers: { authorization: `Bearer ${firstToken}` },
      payload: { currentPassword: "senha-errada", newPassword: "senha-nova-123" }
    });
    assert.equal(wrongPassword.statusCode, 400);

    const changeResponse = await app.inject({
      method: "POST",
      url: "/api/v1/auth/change-password",
      headers: { authorization: `Bearer ${firstToken}` },
      payload: { currentPassword: "senha-antiga-123", newPassword: "senha-nova-123" }
    });
    assert.equal(changeResponse.statusCode, 204);

    for (const token of [firstToken, secondToken]) {
      const oldSessionResponse = await app.inject({
        method: "GET",
        url: "/api/v1/auth/me",
        headers: { authorization: `Bearer ${token}` }
      });
      assert.equal(oldSessionResponse.statusCode, 401);
    }

    const oldPasswordLogin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email, password: "senha-antiga-123" }
    });
    assert.equal(oldPasswordLogin.statusCode, 401);

    const newPasswordLogin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email, password: "senha-nova-123" }
    });
    assert.equal(newPasswordLogin.statusCode, 200);
  } finally {
    await removeUser(userId);
    await app.close();
  }
});
