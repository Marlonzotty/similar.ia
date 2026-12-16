import { roleValues, type ReportActor, type RoleCode } from "@similiaria/domain";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env";
import { queryDatabase } from "../../db/client";
import { ensureCreditWallet, getCreditBalance } from "../credits/repository";

export type AuthUser = ReportActor & {
  email: string;
  credits: number;
  emailVerified: boolean;
};

type SeedUserRecord = AuthUser & {
  passwordHash: string;
};

type SessionRecord = {
  token: string;
  userId: string;
  createdAt: string;
};

export const SESSION_TTL_MS = 1000 * 60 * 60 * 8;
const SESSION_COOKIE_NAME = "similiaria_session";

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt-v2$${salt}$${scryptSync(password, salt, 64).toString("hex")}`;
}

function buildSeedUser(
  id: string,
  name: string,
  email: string,
  role: RoleCode,
  password: string
): SeedUserRecord {
  return {
    id,
    name,
    email,
    role,
    credits: role === "client" ? 10 : 0,
    emailVerified: true,
    passwordHash: hashPassword(password)
  };
}

const seedUsers: SeedUserRecord[] = env.NODE_ENV === "production" ? [] : [
  buildSeedUser("seed-admin", "Admin Seed", "admin@similiaria.local", "admin", "admin123"),
  buildSeedUser("seed-reviewer", "Revisor Seed", "reviewer@similiaria.local", "reviewer", "reviewer123"),
  buildSeedUser("seed-client", "Cliente Seed", "client@similiaria.local", "client", "client123")
];

const usersByEmail = new Map(seedUsers.map((user) => [user.email.toLowerCase(), user]));
const usersById = new Map(seedUsers.map((user) => [user.id, user]));
const sessions = new Map<string, SessionRecord>();

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

function scrubPassword(user: SeedUserRecord, credits = user.credits): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    credits,
    emailVerified: user.emailVerified
  };
}

function safeEquals(left: string, right: string) {
  const leftDigest = digest(left);
  const rightDigest = digest(right);

  return timingSafeEqual(leftDigest, rightDigest);
}

function verifyPassword(password: string, stored: string) {
  const current = /^scrypt-v2\$([a-f0-9]{32})\$([a-f0-9]{128})$/u.exec(stored);
  if (current) return { ok: safeEquals(scryptSync(password, current[1], 64).toString("hex"), current[2]), legacy: false };
  if (!/^[a-f0-9]{128}$/u.test(stored)) return { ok: false, legacy: false };
  const legacySalt = env.LEGACY_PASSWORD_SALT || env.SESSION_SECRET;
  return { ok: safeEquals(scryptSync(password, legacySalt, 64).toString("hex"), stored), legacy: true };
}

export function listSeedUsers() {
  return seedUsers.map(scrubPassword);
}

export function getSessionCookieName() {
  return SESSION_COOKIE_NAME;
}

export function isRoleCode(value: string): value is RoleCode {
  return roleValues.includes(value as RoleCode);
}

export async function authenticateSeedUser(email: string, password: string) {
  const user = usersByEmail.get(email.toLowerCase());

  if (user && verifyPassword(password, user.passwordHash).ok) {
    return {
      ...scrubPassword(user, await getCreditBalance(user.id, user.credits)),
      role: user.role
    };
  }

  const result = await queryDatabase<{
    id: string;
    name: string;
    email: string;
    password_hash: string;
    status: string;
    email_verified: boolean;
    access_role: RoleCode;
  }>(
    `SELECT u.id, u.name, u.email, u.password_hash, u.status, u.email_verified,
            COALESCE(s.role, u.role) AS access_role
     FROM app_users u LEFT JOIN app_user_staff s ON s.user_id = u.id AND u.email_verified
     WHERE u.email = $1`,
    [email.trim().toLowerCase()]
  );
  const stored = result.rows[0];

  if (!stored || stored.status !== "active") return null;
  const verified = verifyPassword(password, stored.password_hash);
  if (!verified.ok) return null;
  if (verified.legacy) {
    const migrated = await queryDatabase(
      "UPDATE app_users SET password_hash = $3, updated_at = NOW() WHERE id = $1 AND password_hash = $2",
      [stored.id, stored.password_hash, hashPassword(password)]
    );
    if (!migrated.rowCount) return null;
  }

  return {
    id: stored.id,
    name: stored.name,
    email: stored.email,
    role: stored.access_role,
    credits: await getCreditBalance(stored.id),
    emailVerified: stored.email_verified
  };
}

export async function createClientUser(input: { name: string; email: string; password: string }) {
  const email = input.email.trim().toLowerCase();
  if (usersByEmail.has(email)) {
    throw new Error("Este email já está cadastrado.");
  }

  const result = await queryDatabase<{ id: string; name: string; email: string }>(
    `INSERT INTO app_users (name, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, name, email`,
    [input.name.trim(), email, hashPassword(input.password)]
  );
  const created = result.rows[0]!;
  await ensureCreditWallet(created.id, 0);

  return {
    id: created.id,
    name: created.name,
    email: created.email,
    role: "client" as const,
    credits: 0,
    emailVerified: false
  } satisfies AuthUser;
}

export function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const session: SessionRecord = {
    token,
    userId,
    createdAt: new Date().toISOString()
  };

  sessions.set(token, session);

  return session;
}

export function destroySessionsForUser(userId: string) {
  for (const [token, session] of sessions) {
    if (session.userId === userId) {
      sessions.delete(token);
    }
  }
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const seedUser = usersById.get(userId);

  if (seedUser) {
    if (!verifyPassword(currentPassword, seedUser.passwordHash).ok) {
      return false;
    }
    seedUser.passwordHash = hashPassword(newPassword);
    destroySessionsForUser(userId);
    return true;
  }

  const result = await queryDatabase<{ password_hash: string }>(
    "SELECT password_hash FROM app_users WHERE id = $1 AND status = 'active'",
    [userId]
  );
  const stored = result.rows[0];

  if (!stored || !verifyPassword(currentPassword, stored.password_hash).ok) {
    return false;
  }

  const updated = await queryDatabase(
    "UPDATE app_users SET password_hash = $2, updated_at = NOW() WHERE id = $1 AND password_hash = $3 AND status = 'active'",
    [userId, hashPassword(newPassword), stored.password_hash]
  );
  if (!updated.rowCount) return false;
  destroySessionsForUser(userId);
  return true;
}

export async function getUserFromSessionToken(token: string | undefined) {
  if (!token) {
    return null;
  }

  const session = sessions.get(token);

  if (!session) {
    return null;
  }

  const createdAtMs = new Date(session.createdAt).getTime();

  if (Date.now() - createdAtMs > SESSION_TTL_MS) {
    sessions.delete(token);
    return null;
  }

  const seedUser = usersById.get(session.userId);
  if (seedUser) {
    return scrubPassword(seedUser, await getCreditBalance(seedUser.id, seedUser.credits));
  }

  const result = await queryDatabase<{
    id: string;
    name: string;
    email: string;
    status: string;
    email_verified: boolean;
    access_role: RoleCode;
  }>(
    `SELECT u.id, u.name, u.email, u.status, u.email_verified, COALESCE(s.role, u.role) AS access_role
     FROM app_users u LEFT JOIN app_user_staff s ON s.user_id = u.id AND u.email_verified
     WHERE u.id = $1`,
    [session.userId]
  );
  const user = result.rows[0];

  if (!user || user.status !== "active") {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.access_role,
    credits: await getCreditBalance(user.id),
    emailVerified: user.email_verified
  } satisfies AuthUser;
}

export function destroySession(token: string | undefined) {
  if (!token) {
    return false;
  }

  return sessions.delete(token);
}

export function resetAuthStore() {
  sessions.clear();
}
