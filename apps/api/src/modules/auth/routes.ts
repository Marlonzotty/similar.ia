import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  authenticateSeedUser,
  changePassword,
  createClientUser,
  createSession,
  destroySession,
  getSessionCookieName
} from "./store";
import { createVerificationToken, sendVerificationEmail, validateEmailForSignup, verifyEmailToken } from "./email-verification";
import { incrementMetric } from "../../observability/metrics";
import { env } from "../../config/env";

const loginSchema = z.object({
  email: z.string().trim().min(1).max(190),
  password: z.string().min(1).max(200)
});

const signupSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().max(190).email("Informe um e-mail válido."),
  password: z.string().min(8).max(200)
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(200)
});

const verifyEmailSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/i)
});

function secureFlag() { return env.NODE_ENV === "production" ? "; Secure" : ""; }

function buildSessionCookie(token: string) {
  return `${getSessionCookieName()}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${secureFlag()}`;
}

function buildExpiredSessionCookie() {
  return `${getSessionCookieName()}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag()}`;
}

function readBearerToken(authorization: string | undefined) {
  if (!authorization?.startsWith("Bearer ")) {
    return undefined;
  }

  return authorization.slice("Bearer ".length).trim();
}

export async function registerAuthRoutes(app: FastifyInstance) {
  app.post("/api/v1/auth/signup", async (request, reply) => {
    const input = signupSchema.parse(request.body ?? {});
    let user;

    try {
      if (env.EMAIL_VERIFICATION_ENABLED) {
        await validateEmailForSignup(input.email);
      }
      user = await createClientUser(input);
      if (env.EMAIL_VERIFICATION_ENABLED) {
        const verificationToken = await createVerificationToken(user.id);
        await sendVerificationEmail({
          email: user.email,
          name: user.name,
          token: verificationToken
        });
      }
    } catch (error) {
      if (error instanceof Error && /unique|cadastrado/i.test(error.message)) {
        return reply.code(409).send({ message: "Este email já está cadastrado." });
      }
      if (error instanceof Error && /temporários|domínio|SMTP/i.test(error.message)) {
        return reply.code(400).send({ message: error.message });
      }
      throw error;
    }

    if (!env.EMAIL_VERIFICATION_ENABLED) {
      const session = createSession(user.id);
      reply.header("set-cookie", buildSessionCookie(session.token));
      return reply.code(201).send({
        message: "Conta criada e pronta para uso.",
        user,
        session: { token: session.token }
      });
    }

    return reply.code(202).send({
      message: "Conta criada. Confirme o email para liberar o acesso.",
      email: user.email,
      emailVerified: false
    });
  });

  app.post("/api/v1/auth/verify-email", async (request, reply) => {
    const { token } = verifyEmailSchema.parse(request.body ?? {});
    const verified = await verifyEmailToken(token);

    if (!verified) {
      return reply.code(400).send({ message: "Link de confirmação inválido ou expirado." });
    }

    return { message: "Email confirmado. Agora você já pode entrar." };
  });

  app.post("/api/v1/auth/login", async (request, reply) => {
    const credentials = loginSchema.parse(request.body ?? {});
    const user = await authenticateSeedUser(credentials.email, credentials.password);

    if (!user) {
      incrementMetric("auth.login.failed");
      request.log.warn(
        {
          event: "auth.login.failed"
        },
        "Login failed"
      );
      return reply.code(401).send({ message: "E-mail ou senha incorretos." });
    }

    if (env.EMAIL_VERIFICATION_ENABLED && !user.emailVerified) {
      return reply.code(403).send({ message: "Confirme seu email antes de entrar." });
    }

    const session = createSession(user.id);
    incrementMetric("auth.login.success");
    reply.header("set-cookie", buildSessionCookie(session.token));
    request.log.info(
      {
        event: "auth.login.success",
        actorUserId: user.id,
        role: user.role
      },
      "Login succeeded"
    );

    return {
      user,
      session: {
        token: session.token
      }
    };
  });

  app.post("/api/v1/auth/logout", async (request, reply) => {
    const tokenFromHeader = readBearerToken(request.headers.authorization);
    const tokenFromCookie = request.headers.cookie
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${getSessionCookieName()}=`))
      ?.slice(getSessionCookieName().length + 1);

    destroySession(tokenFromHeader ?? (tokenFromCookie ? decodeURIComponent(tokenFromCookie) : undefined));
    incrementMetric("auth.logout");
    reply.header("set-cookie", buildExpiredSessionCookie());
    request.log.info({ event: "auth.logout" }, "Logout completed");

    return reply.code(204).send();
  });

  app.post("/api/v1/auth/change-password", { preHandler: app.authenticate }, async (request, reply) => {
    const input = changePasswordSchema.parse(request.body ?? {});
    const user = request.currentUser!;
    const changed = await changePassword(user.id, input.currentPassword, input.newPassword);

    if (!changed) {
      return reply.code(400).send({ message: "A senha atual está incorreta." });
    }

    return reply.code(204).send();
  });

  app.get("/api/v1/auth/me", { preHandler: app.authenticate }, async (request) => {
    return {
      user: request.currentUser
    };
  });

}
