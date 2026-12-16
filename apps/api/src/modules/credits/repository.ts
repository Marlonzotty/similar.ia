import { queryDatabase, withTransaction } from "../../db/client";

export async function ensureCreditWallet(userId: string, initialBalance = 0) {
  await queryDatabase(
    `INSERT INTO credit_wallets (user_id, balance)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, initialBalance]
  );
}

export async function getCreditBalance(userId: string, initialBalance = 0) {
  await ensureCreditWallet(userId, initialBalance);
  const result = await queryDatabase<{ balance: number }>(
    "SELECT balance FROM credit_wallets WHERE user_id = $1",
    [userId]
  );
  return Number(result.rows[0]?.balance ?? 0);
}

export async function grantCredits(userId: string, amount: number, description: string | null = null) {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error("Credit amount must be a positive integer.");
  }

  return withTransaction(async (client) => {
    await client.query(
      `INSERT INTO credit_wallets (user_id, balance)
       VALUES ($1, 0)
       ON CONFLICT (user_id) DO NOTHING`,
      [userId]
    );
    const wallet = await client.query<{ balance: number }>(
      "SELECT balance FROM credit_wallets WHERE user_id = $1 FOR UPDATE",
      [userId]
    );
    const before = Number(wallet.rows[0]?.balance ?? 0);
    const after = before + amount;

    await client.query(
      "UPDATE credit_wallets SET balance = $2, updated_at = NOW() WHERE user_id = $1",
      [userId, after]
    );
    await client.query(
      `INSERT INTO credit_transactions (user_id, kind, amount, balance_before, balance_after, description)
       VALUES ($1, 'grant', $2, $3, $4, $5)`,
      [userId, amount, before, after, description]
    );

    return { balance: after };
  });
}

export async function consumeCreditsForLaud(userId: string, laudId: string, creditCost: number) {
  if (!Number.isInteger(creditCost) || creditCost <= 0) {
    throw new Error("Laud credit cost must be a positive integer.");
  }

  return withTransaction(async (client) => {
    await client.query(
      `INSERT INTO credit_wallets (user_id, balance)
       VALUES ($1, 0)
       ON CONFLICT (user_id) DO NOTHING`,
      [userId]
    );
    const wallet = await client.query<{ balance: number }>(
      "SELECT balance FROM credit_wallets WHERE user_id = $1 FOR UPDATE",
      [userId]
    );
    const before = Number(wallet.rows[0]?.balance ?? 0);

    if (before < creditCost) {
      return { ok: false as const, balance: before };
    }

    const after = before - creditCost;
    await client.query(
      "UPDATE credit_wallets SET balance = $2, updated_at = NOW() WHERE user_id = $1",
      [userId, after]
    );
    await client.query(
      `INSERT INTO credit_transactions (user_id, laud_id, kind, amount, balance_before, balance_after, description)
       VALUES ($1, $2, 'consumption', $3, $4, $5, $6)`,
      [userId, laudId, -creditCost, before, after, "Leitura de laudo"]
    );
    await client.query(
      `INSERT INTO user_laud_access (user_id, laud_id, credit_cost, access_count, total_credits_spent)
       VALUES ($1, $2, $3, 1, $3)
       ON CONFLICT (user_id, laud_id) DO UPDATE SET
         credit_cost = EXCLUDED.credit_cost,
         access_count = user_laud_access.access_count + 1,
         total_credits_spent = user_laud_access.total_credits_spent + EXCLUDED.credit_cost,
         last_access_at = NOW()`,
      [userId, laudId, creditCost]
    );

    return { ok: true as const, balance: after };
  });
}

export async function hasPurchasedLaudAccess(userId: string, laudId: string) {
  const result = await queryDatabase(
    "SELECT 1 FROM user_laud_access WHERE user_id = $1 AND laud_id = $2 AND access_count > 0",
    [userId, laudId]
  );
  return Boolean(result.rowCount);
}
