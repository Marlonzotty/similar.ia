import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createApp } from "../../app";
import { env } from "../../config/env";
import { queryDatabase, closeDatabase } from "../../db/client";

test("admin credit lookup and grant are exact, protected, atomic and idempotent", async () => {
  const app = createApp();
  const originalVerification = env.EMAIL_VERIFICATION_ENABLED;
  const email = "qa-credit-one@example.com";
  const otherEmail = "qa-credit-two@example.com";
  const users: string[] = [];
  try {
    env.EMAIL_VERIFICATION_ENABLED = false;
    await app.ready();
    const signUp = async (address: string) => {
      const result = await app.inject({ method: "POST", url: "/api/v1/auth/signup", payload: { name: "Conta fictícia QA", email: address, password: "fixture-12345" } });
      assert.equal(result.statusCode, 201);
      const data = result.json();
      users.push(data.user.id);
      return data;
    };
    const user = await signUp(email);
    const other = await signUp(otherEmail);
    const auth = async (role: string) => {
      const result = await app.inject({method: "POST", url: "/api/v1/auth/login", payload: {email: role + "@similiaria.local", password: role + "123"}});
      assert.equal(result.statusCode, 200);
      return { authorization: "Bearer " + result.json().session.token };
    };
    const admin = await auth("admin");
    const reviewer = await auth("reviewer");
    const client = { authorization: "Bearer " + user.session.token };
    const lookup = (headers: Record<string, string>, address = email) => app.inject({ method: "POST", url: "/api/v1/admin/credits/lookup", headers, payload: { email: address } });
    const grant = (headers: Record<string, string>, payload: Record<string, unknown>) => app.inject({ method: "POST", url: "/api/v1/admin/credits/grant", headers, payload });
    const input = { accountId: user.user.id, email, amount: 100, expectedBalance: 0, operationId: randomUUID(), reason: "Crédito fictício de teste" };
    assert.equal((await lookup({})).statusCode, 401);
    assert.equal((await lookup(client)).statusCode, 403);
    assert.equal((await lookup(reviewer)).statusCode, 403);
    assert.equal((await grant({}, input)).statusCode, 401);
    assert.equal((await grant(client, input)).statusCode, 403);
    assert.equal((await grant(reviewer, input)).statusCode, 403);
    assert.equal((await lookup(admin, "qa-credit@example.com")).statusCode, 404);
    const found = await lookup(admin, email.toUpperCase());
    assert.equal(found.statusCode, 200);
    assert.equal(found.json().account.id, user.user.id);
    assert.equal(found.json().account.balance, 0);
    assert.equal(found.json().account.emailVerified, false);
    assert.equal(found.json().verificationRequired, false);
    assert.doesNotMatch(found.body, /password|token|qa-credit-two/);
    assert.equal((await grant(admin, { ...input, email: otherEmail })).statusCode, 404);
    assert.equal((await grant(admin, { ...input, amount: -100 })).statusCode, 400);
    assert.equal((await grant(admin, { ...input, amount: 1.5 })).statusCode, 400);
    assert.equal((await grant(admin, { ...input, amount: 100001 })).statusCode, 400);
    env.EMAIL_VERIFICATION_ENABLED = true;
    assert.equal((await grant(admin, input)).statusCode, 409, "must respect active email-verification policy");
    assert.equal((await lookup(admin)).json().account.balance, 0);
    env.EMAIL_VERIFICATION_ENABLED = false;
    // Simultaneous retries of the same operation add only 100.
    const results = await Promise.all([grant(admin, input), grant(admin, input)]);
    assert.deepEqual(results.map(r => r.statusCode), [200, 200]);
    assert.deepEqual(results.map(r => r.json().replayed).sort(), [false, true]);
    assert.equal(results[0]!.json().transaction.id, input.operationId);
    assert.equal((await grant(admin, { ...input, amount: 50 })).statusCode, 409);
    assert.equal((await grant(admin, { ...input, accountId: other.user.id, email: otherEmail })).statusCode, 409);
    assert.equal((await grant(admin, { ...input, operationId: randomUUID() })).statusCode, 409, "stale displayed balance");
    const history = (await lookup(admin)).json().account;
    assert.equal(history.balance, 100);
    assert.equal(history.history.length, 1);
    assert.equal(history.history[0].balanceBefore, 0);
    assert.equal(history.history[0].balanceAfter, 100);
    assert.equal(history.history[0].grantedBy, "seed-admin");
    assert.equal(history.history[0].description, input.reason);
    assert.equal(history.emailVerified, false, "grant must not mark email verified");
    assert.equal((await lookup(admin, otherEmail)).json().account.balance, 0);
    assert.equal((await app.inject({ method: "GET", url: "/api/v1/me/credits", headers: client })).json().balance, 100);
    await queryDatabase("UPDATE app_users SET status = 'suspended' WHERE id = $1", [user.user.id]);
    assert.equal((await grant(admin, { ...input, expectedBalance: 100, operationId: randomUUID() })).statusCode, 409);
    assert.equal((await lookup(admin)).json().account.balance, 100);
  } finally {
    env.EMAIL_VERIFICATION_ENABLED = originalVerification;
    await app.close();
    for (const id of users) {
      await queryDatabase("DELETE FROM credit_transactions WHERE user_id=$1", [id]);
      await queryDatabase("DELETE FROM credit_wallets WHERE user_id=$1", [id]);
      await queryDatabase("DELETE FROM app_users WHERE id=$1", [id]);
    }
    await closeDatabase();
  }
});
