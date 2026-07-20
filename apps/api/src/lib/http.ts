import type { NextFunction, Request, Response } from "express";
import { createHash } from "node:crypto";
import { prisma } from "./prisma.js";

export const SESSION_COOKIE = "hex_war_session";

function cookieValue(req: Request, name: string) {
  const entry = req.headers.cookie?.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : undefined;
}

export function sessionTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function getSessionUser(req: Request) {
  const token = cookieValue(req, SESSION_COOKIE);
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: sessionTokenHash(token) },
    include: { user: { select: { id: true, email: true, nickname: true } } },
  });
  if (!session || session.expiresAt <= new Date()) {
    if (session) await prisma.session.delete({ where: { id: session.id } });
    return null;
  }
  return session.user;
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
