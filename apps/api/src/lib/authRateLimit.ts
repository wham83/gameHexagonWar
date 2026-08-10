import type { NextFunction, Request, Response } from "express";
import { HttpError } from "./http.js";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

/** Lightweight per-process protection for account endpoints. Use a shared limiter at multi-instance scale. */
export function authRateLimit(action: string, limit: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${action}:${req.ip}`;
    const now = Date.now();
    const bucket = buckets.get(key);
    const active = bucket && bucket.resetAt > now ? bucket : { count: 0, resetAt: now + windowMs };
    active.count += 1;
    buckets.set(key, active);
    if (active.count <= limit) return next();
    const retryAfter = Math.max(1, Math.ceil((active.resetAt - now) / 1000));
    res.setHeader("Retry-After", String(retryAfter));
    return next(new HttpError(429, "Too many account requests. Please try again later."));
  };
}
