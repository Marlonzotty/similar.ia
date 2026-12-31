import { z } from "zod";
import { loadEnvFile } from "node:process";
import { resolve } from "node:path";

for (const envPath of [resolve(process.cwd(), ".env"), resolve(process.cwd(), "../../.env")]) {
  try {
    loadEnvFile(envPath);
    break;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(3333),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  SESSION_SECRET: z.string().min(1).default("change-me"),
  LEGACY_PASSWORD_SALT: z.string().optional(),
  DATABASE_URL: z.string().min(1).default("postgres://user:password@localhost:5432/similiaria"),
  DATABASE_SSL: z
    .union([z.literal("true"), z.literal("false")])
    .default("false")
    .transform((value) => value === "true"),
  LAUD_STORAGE_DIR: z.string().min(1).default("./data/laudos"),
  EDITORIAL_STORE: z.enum(["memory", "database"]).default("memory"),
  EDITORIAL_CLAMSCAN_PATH: z.string().min(1).optional(),
  EDITORIAL_SCAN_PUBLIC_KEY: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).max(512).optional()),
  CRM_STORE: z.enum(["memory", "database"]).default("memory"),
  CRM_ENABLED: z.preprocess((value) => value === "" ? undefined : value, z.enum(["true", "false"]).optional()),
  LAUD_OCR_IMAGE: z.string().min(1).default("jbarlow83/ocrmypdf-alpine@sha256:e28221f8e3e42fb4f560d146d347ad414b55d8ad1b46eaed112b7322b7a417f7"),
  AI_PROVIDER_API_KEY: z.preprocess((value) => value === "" ? undefined : value, z.string().min(1).optional()),
  AI_PROVIDER_MODEL: z.string().min(1).default("gpt-4.1-mini"),
  REELS_AI_MODEL: z.string().trim().min(1).default("gpt-6-luna"),
  AI_PROVIDER_EMBEDDING_MODEL: z.string().min(1).default("text-embedding-3-small"),
  AI_PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(180_000).default(60_000),
  AI_PROVIDER_FORCE_FAILURE: z
    .union([z.literal("true"), z.literal("false")])
    .default("false")
    .transform((value) => value === "true"),
  EMAIL_VERIFICATION_ENABLED: z
    .union([z.literal("true"), z.literal("false")])
    .default("false")
    .transform((value) => value === "true"),
  EMAIL_MODE: z.enum(["console", "smtp"]).default("console"),
  EMAIL_FROM: z.string().email().default("no-reply@similiaria.local"),
  EMAIL_VERIFY_URL: z.string().url().default("http://localhost:3000/verify-email"),
  EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  EMAIL_CHECK_MX: z
    .union([z.literal("true"), z.literal("false")])
    .default("true")
    .transform((value) => value === "true"),
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z
    .union([z.literal("true"), z.literal("false")])
    .default("false")
    .transform((value) => value === "true"),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional()
});

const parsed = envSchema.parse(process.env);
export const env = {
  ...parsed,
  crmEnabled: parsed.CRM_ENABLED === "true" || (parsed.CRM_ENABLED === undefined && parsed.NODE_ENV !== "production")
};
if (env.NODE_ENV === "production" && env.crmEnabled && env.CRM_STORE !== "database") {
  throw new Error("Production CRM requires CRM_STORE=database.");
}

if (env.NODE_ENV === "production" && env.SESSION_SECRET.trim().length < 32) {
  throw new Error("Set a non-default SESSION_SECRET of at least 32 characters before production startup.");
}
