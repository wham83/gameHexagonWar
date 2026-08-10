import type { NextFunction, Request, Response } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { prisma } from "./prisma.js";

export const SESSION_COOKIE = "hex_war_session";
export const CSRF_COOKIE = "hex_war_csrf";

export function cookieValue(req: Request, name: string) {
  const entry = req.headers.cookie?.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : undefined;
}

export function sessionTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function getSessionTokenHash(req: Request) {
  const token = cookieValue(req, SESSION_COOKIE);
  return token ? sessionTokenHash(token) : undefined;
}

async function getSession(req: Request) {
  const tokenHash = getSessionTokenHash(req);
  if (!tokenHash) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: { select: { id: true, email: true, nickname: true } } },
  });
  if (!session || session.expiresAt <= new Date()) {
    if (session) await prisma.session.delete({ where: { id: session.id } });
    return null;
  }
  return session;
}

export async function getSessionUser(req: Request) {
  const session = await getSession(req);
  if (!session) return null;
  void prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  return session.user;
}

export async function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const publicPaths = new Set([
    "/api/auth/register",
    "/api/auth/login",
    "/api/auth/request-password-reset",
    "/api/auth/reset-password",
    "/api/auth/verify-email",
  ]);
  if (publicPaths.has(req.path)) return next();

  const session = await getSession(req);
  if (!session) return next();
  const csrfToken = req.get("x-csrf-token");
  const csrfCookie = cookieValue(req, CSRF_COOKIE);
  if (!csrfToken || !csrfCookie || csrfToken.length !== csrfCookie.length || !timingSafeEqual(Buffer.from(csrfToken), Buffer.from(csrfCookie)) || sessionTokenHash(csrfToken) !== session.csrfTokenHash) {
    return next(new HttpError(403, "Invalid CSRF token"));
  }
  return next();
}

export function requestContext(req: Request) {
  const forwarded = req.get("x-forwarded-for")?.split(",")[0]?.trim();
  return { ipAddress: forwarded || req.ip, userAgent: req.get("user-agent")?.slice(0, 512) };
}

export async function getUserId(req: Request) {
  const user = await getSessionUser(req);
  if (!user) throw new HttpError(401, "Authentication required");
  return user.id;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function asyncRoute<T>(handler: (req: Request, res: Response) => Promise<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const message = err instanceof Error ? err.message : "Unknown error";
  const status = err instanceof HttpError ? err.status : message.toLowerCase().includes("not found") ? 404 : 400;
  res.status(status).json({ error: message });
}
