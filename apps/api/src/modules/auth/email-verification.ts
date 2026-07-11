import { randomBytes, createHash } from "node:crypto";
import { promises as dns } from "node:dns";
import nodemailer from "nodemailer";
import { isDisposableEmail } from "@visulima/disposable-email-domains";
import { env } from "../../config/env";
import { queryDatabase, withTransaction } from "../../db/client";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function getDomain(email: string) {
  return email.trim().toLowerCase().split("@").pop() ?? "";
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/gu, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character] ?? character);
}

export async function validateEmailForSignup(email: string) {
  if (isDisposableEmail(email)) {
    throw new Error("Emails temporários ou descartáveis não são aceitos.");
  }

  if (!env.EMAIL_CHECK_MX) {
    return;
  }

  const domain = getDomain(email);
  try {
    const records = await dns.resolveMx(domain);
    if (!records.length) {
      throw new Error("O domínio do email não possui servidor de recebimento configurado.");
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("não possui")) {
      throw error;
    }
    throw new Error("Não foi possível validar o domínio do email.");
  }
}

export async function createVerificationToken(userId: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + env.EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000);

  await queryDatabase("DELETE FROM email_verification_tokens WHERE user_id = $1 AND consumed_at IS NULL", [userId]);
  await queryDatabase(
    `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, hashToken(token), expiresAt]
  );

  return token;
}

export async function verifyEmailToken(token: string) {
  return withTransaction(async (client) => {
    const result = await client.query<{ user_id: string }>(
      `SELECT user_id
       FROM email_verification_tokens
       WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > NOW()
       FOR UPDATE`,
      [hashToken(token)]
    );
    const record = result.rows[0];

    if (!record) {
      return false;
    }

    await client.query(
      `UPDATE app_users
       SET email_verified = TRUE, email_verified_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [record.user_id]
    );
    await client.query(
      "UPDATE email_verification_tokens SET consumed_at = NOW() WHERE token_hash = $1",
      [hashToken(token)]
    );
    return true;
  });
}

export async function sendVerificationEmail(input: { email: string; name: string; token: string }) {
  const verificationUrl = `${env.EMAIL_VERIFY_URL}?token=${encodeURIComponent(input.token)}`;
  const safeName = escapeHtml(input.name);

  if (env.EMAIL_MODE === "console") {
    console.info(`[email-verification] ${input.email}: ${verificationUrl}`);
    return { delivered: false as const, previewUrl: verificationUrl };
  }

  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    throw new Error("SMTP não configurado para envio de email.");
  }

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS
    },
    disableFileAccess: true,
    disableUrlAccess: true
  });

  await transporter.sendMail({
    from: env.EMAIL_FROM,
    to: input.email,
    subject: "Confirme sua conta SimilarIA",
    text: `Olá, ${input.name}. Confirme sua conta acessando: ${verificationUrl}`,
    html: `<p>Olá, ${safeName}.</p><p>Confirme sua conta clicando no link abaixo:</p><p><a href="${verificationUrl}">Confirmar email</a></p><p>Este link expira em ${env.EMAIL_VERIFICATION_TTL_HOURS} hora(s).</p>`
  });

  return { delivered: true as const };
}
