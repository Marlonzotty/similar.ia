import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ReportActor, RoleCode } from "@similiaria/domain";
import { getSessionCookieName, getUserFromSessionToken } from "./store";

type RequireRoleOptions = {
  allow: RoleCode[];
};

function parseCookies(cookieHeader: string | undefined) {
  if (!cookieHeader) {
    return new Map<string, string>();
  }

  return new Map(
    cookieHeader
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const separatorIndex = part.indexOf("=");
        const key = separatorIndex >= 0 ? part.slice(0, separatorIndex) : part;
        const value = separatorIndex >= 0 ? part.slice(separatorIndex + 1) : "";
        return [key, decodeURIComponent(value)];
      })
  );
}

function getSessionToken(request: FastifyRequest) {
  const authorization = request.headers.authorization;

  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length).trim();
  }

  const cookies = parseCookies(request.headers.cookie);
  return cookies.get(getSessionCookieName());
}

function unauthorized(reply: FastifyReply, message: string) {
  return reply.code(401).send({ message });
}

function forbidden(reply: FastifyReply, message: string) {
  return reply.code(403).send({ message });
}

export function registerAuthPlugin(app: FastifyInstance) {
  app.decorateRequest("currentUser", null);

  app.decorate("authenticate", async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    const user = await getUserFromSessionToken(getSessionToken(request));

    if (!user) {
      return unauthorized(reply, "Authentication required");
    }

    request.currentUser = user;
  });

  app.decorate(
    "requireRole",
    function requireRole(options: RequireRoleOptions) {
      return async (request: FastifyRequest, reply: FastifyReply) => {
        await app.authenticate(request, reply);

        if (reply.sent) {
          return;
        }

        if (!request.currentUser || !options.allow.includes(request.currentUser.role)) {
          return forbidden(reply, "Insufficient role");
        }
      };
    }
  );
}

export function getActorFromRequest(request: FastifyRequest): ReportActor {
  if (!request.currentUser) {
    throw new Error("Authenticated user missing from request context.");
  }

  return {
    id: request.currentUser.id,
    name: request.currentUser.name,
    role: request.currentUser.role
  };
}

declare module "fastify" {
  interface FastifyRequest {
    currentUser: import("./store").AuthUser | null;
  }

  interface FastifyInstance {
    authenticate(request: FastifyRequest, reply: FastifyReply): Promise<unknown>;
    requireRole(
      options: RequireRoleOptions
    ): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
