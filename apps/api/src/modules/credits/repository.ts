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

    // Lock the user's wallet before checking existing access: concurrent purchases
    // for that user are serialized, including two detail requests for the same laudo.
    // Existing access is independent of current balance or price; preserve historical spend.
    const existing = await client.query(
      `UPDATE user_laud_access
       SET access_count = access_count + 1, last_access_at = GREATEST(last_access_at, NOW())
       WHERE user_id = $1 AND laud_id = $2 AND access_count > 0
       RETURNING laud_id`,
      [userId, laudId]
    );
    if (existing.rowCount === 1) {
      return { ok: true as const, balance: before, chargedCredits: 0 };
    }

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
       VALUES ($1, $2, $3, 1, $3)`,
      [userId, laudId, creditCost]
    );

    return { ok: true as const, balance: after, chargedCredits: creditCost };
  });
}

export async function hasPurchasedLaudAccess(userId: string, laudId: string) {
  const result = await queryDatabase(
    "SELECT 1 FROM user_laud_access WHERE user_id = $1 AND laud_id = $2 AND access_count > 0",
    [userId, laudId]
  );
  return Boolean(result.rowCount);
}

type CreditAccountRow = {
  id: string; name: string; email: string; status: "active" | "suspended";
  email_verified: boolean; email_verified_at: Date | null; balance: number;
};
type CreditLedgerRow = {
  id: string; user_id: string; kind: string; amount: number; balance_before: number;
  balance_after: number; description: string | null; created_at: Date;
};

function grantDescription(actorId: string, reason: string) {
  return JSON.stringify({ source: "admin_credit_panel", actorId, reason });
}

function ledgerEntry(row: CreditLedgerRow) {
  let description = row.description;
  let grantedBy: string | null = null;
  if (row.kind === "grant" && description) {
    try {
      const data = JSON.parse(description);
      if (data?.source === "admin_credit_panel" && typeof data.actorId === "string" && typeof data.reason === "string") {
        description = data.reason;
        grantedBy = data.actorId;
      }
    } catch { /* Existing plain-text descriptions remain unchanged. */ }
  }
  return {
    id: row.id, kind: row.kind, amount: Number(row.amount), balanceBefore: Number(row.balance_before),
    balanceAfter: Number(row.balance_after), description, grantedBy, createdAt: row.created_at
  };
}

export async function lookupCreditAccount(email: string) {
  const result = await queryDatabase<CreditAccountRow>(
    `SELECT u.id, u.name, u.email, u.status, u.email_verified, u.email_verified_at,
            COALESCE(w.balance, 0) AS balance
     FROM app_users u LEFT JOIN credit_wallets w ON w.user_id = u.id::text
     WHERE u.email = $1`, [email.trim().toLowerCase()]
  );
  const account = result.rows[0];
  if (!account) return null;
  const history = await queryDatabase<CreditLedgerRow>(
    `SELECT id, user_id, kind, amount, balance_before, balance_after, description, created_at
     FROM credit_transactions WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 30`, [account.id]
  );
  return {
    id: account.id, name: account.name, email: account.email, status: account.status,
    emailVerified: account.email_verified, emailVerifiedAt: account.email_verified_at,
    balance: Number(account.balance), history: history.rows.map(ledgerEntry)
  };
}

export class CreditGrantError extends Error {
  constructor(message: string, readonly statusCode: number) { super(message); }
}

export async function grantAccountCredits(input: {
  accountId: string; email: string; amount: number; expectedBalance: number;
  operationId: string; reason: string; actorId: string; requireVerified: boolean;
}) {
  const description = grantDescription(input.actorId, input.reason);
  return withTransaction(async (client) => {
    // Lock the registered account and wallet, not any caller-supplied unverified identity.
    const account = await client.query<{ id: string; status: string; email_verified: boolean }>(
      "SELECT id, status, email_verified FROM app_users WHERE id = $1 AND email = $2 FOR UPDATE",
      [input.accountId, input.email.trim().toLowerCase()]
    );
    const user = account.rows[0];
    if (!user) throw new CreditGrantError("Conta não encontrada. Pesquise novamente.", 404);
    await client.query("INSERT INTO credit_wallets (user_id, balance) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING", [user.id]);
    const wallet = await client.query<{ balance: number }>("SELECT balance FROM credit_wallets WHERE user_id = $1 FOR UPDATE", [user.id]);
    const before = Number(wallet.rows[0]!.balance);
    // The existing primary key is our operation ID. Replaying an acknowledged or timed-out request
    // returns the original receipt; it never adds more credits.
    const previous = await client.query<CreditLedgerRow>(
      "SELECT id, user_id, kind, amount, balance_before, balance_after, description, created_at FROM credit_transactions WHERE id = $1",
      [input.operationId]
    );
    if (previous.rows[0]) {
      const entry = previous.rows[0];
      if (entry.user_id !== user.id || entry.kind !== "grant" || entry.amount !== input.amount ||
          entry.description !== description || entry.balance_before !== input.expectedBalance) {
        throw new CreditGrantError("Identificador de operação já utilizado.", 409);
      }
      return { balance: before, transaction: ledgerEntry(entry), replayed: true };
    }
    if (user.status !== "active") throw new CreditGrantError("Conta suspensa: não é possível conceder créditos.", 409);
    if (input.requireVerified && !user.email_verified) throw new CreditGrantError("Confirme o e-mail da conta antes de conceder créditos.", 409);
    if (before !== input.expectedBalance) throw new CreditGrantError("O saldo mudou. Pesquise novamente antes de confirmar.", 409);
    const after = before + input.amount;
    if (after > 2147483647) throw new CreditGrantError("Saldo excede o limite permitido.", 409);
    const insertion = await client.query<CreditLedgerRow>(
      `INSERT INTO credit_transactions (id, user_id, kind, amount, balance_before, balance_after, description)
       VALUES ($1, $2, 'grant', $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING
       RETURNING id, user_id, kind, amount, balance_before, balance_after, description, created_at`,
      [input.operationId, user.id, input.amount, before, after, description]
    );
    if (!insertion.rows[0]) throw new CreditGrantError("Identificador de operação já utilizado.", 409);
    await client.query("UPDATE credit_wallets SET balance = $2, updated_at = NOW() WHERE user_id = $1", [user.id, after]);
    return { balance: after, transaction: ledgerEntry(insertion.rows[0]), replayed: false };
  });
}
