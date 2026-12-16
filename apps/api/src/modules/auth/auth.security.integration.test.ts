import test from "node:test";
import { scryptSync } from "node:crypto";
import { env } from "../../config/env";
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

test("legacy password upgrades and only a verified, granted account becomes staff", async () => {
  const app = createApp();
  const email = `fixture-${crypto.randomUUID()}@example.test`;
  const password = "Fictitious-pass-39";
  const legacyHash = scryptSync(password, env.LEGACY_PASSWORD_SALT || env.SESSION_SECRET, 64).toString("hex");
  let userId: string | undefined;
  try {
    const created = await queryDatabase<{ id: string }>(
      "INSERT INTO app_users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id", ["Fictitious named account", email, legacyHash]
    );
    userId = created.rows[0].id;
    await queryDatabase("INSERT INTO app_user_staff (user_id, role) VALUES ($1, 'reviewer')", [userId]);
    const login = await app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email, password } });
    assert.equal(login.statusCode, 200);
    assert.equal(login.json().user.role, "client");
    const stored = await queryDatabase<{ password_hash: string }>("SELECT password_hash FROM app_users WHERE id = $1", [userId]);
    assert.match(stored.rows[0].password_hash, /^scrypt-v2\$/u);
    await queryDatabase("UPDATE app_users SET email_verified = TRUE WHERE id = $1", [userId]);
    const headers = { authorization: `Bearer ${login.json().session.token}` };
    const verified = await app.inject({ method: "GET", url: "/api/v1/auth/me", headers });
    assert.equal(verified.json().user.role, "reviewer");
    await queryDatabase("DELETE FROM app_user_staff WHERE user_id = $1", [userId]);
    const revoked = await app.inject({ method: "GET", url: "/api/v1/auth/me", headers });
    assert.equal(revoked.json().user.role, "client");
  } finally {
    await removeUser(userId);
    await app.close();
  }
});
