import type { NextFunction, Request, Response } from "express";
import { prisma } from "./prisma.js";

export async function getTestUserId(req: Request) {
  const headerUserId = req.header("x-test-user-id");
  if (headerUserId) return headerUserId;

  const user = await prisma.user.findFirst({ orderBy: { createdAt: "asc" } });
  if (!user) throw new Error("No seeded user found. Run npm run db:seed first.");
  return user.id;
}

export function asyncRoute<T>(handler: (req: Request, res: Response) => Promise<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const message = err instanceof Error ? err.message : "Unknown error";
  res.status(message.includes("not found") ? 404 : 400).json({ error: message });
}
