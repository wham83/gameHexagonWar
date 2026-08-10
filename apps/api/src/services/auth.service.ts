import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { HttpError, sessionTokenHash } from "../lib/http.js";

const scrypt = promisify(scryptCallback);
const SESSION_DAYS = 30;
const RESET_TOKEN_HOURS = 1;
const VERIFICATION_TOKEN_HOURS = 24;

export type AuthContext = { ipAddress?: string; userAgent?: string };

export const registerSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128),
  nickname: z.string().trim().min(2).max(24),
});

export const loginSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
});

export const requestPasswordResetSchema = z.object({ email: z.string().email().transform((value) => value.toLowerCase()) });
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), password: z.string().min(8).max(128) });
export const verifyEmailSchema = z.object({ token: z.string().min(20).max(200) });

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

async function verifyPassword(password: string, encoded: string) {
  const [algorithm, salt, expectedHex] = encoded.split(":");
  if (algorithm !== "scrypt" || !salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function auditAuthEvent(type: string, context: AuthContext, userId?: string, metadata: Record<string, unknown> = {}) {
  await prisma.authAuditEvent.create({
    data: { type, userId, ipAddress: context.ipAddress, userAgent: context.userAgent, metadata: metadata as Prisma.InputJsonValue },
  });
}

function accountLink(kind: "reset" | "verify", token: string) {
  const origin = process.env.WEB_ORIGIN ?? "http://localhost:5173";
  return `${origin}/?${kind}=${encodeURIComponent(token)}`;
}

async function deliverAccountEmail(to: string, kind: "reset" | "verify", token: string) {
  const link = accountLink(kind, token);
  const webhook = process.env.EMAIL_WEBHOOK_URL;
  if (!webhook) {
    // Deliberately useful in local development without leaking the token in an API response.
    console.info(`[account-email:${kind}] ${to} ${link}`);
    return;
  }
  const response = await fetch(webhook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ to, kind, link, app: "Hexagon War" }),
  });
  if (!response.ok) throw new HttpError(503, "Account email delivery is temporarily unavailable");
}

export async function register(input: z.infer<typeof registerSchema>, context: AuthContext) {
  const data = registerSchema.parse(input);
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) {
    await auditAuthEvent("REGISTER_REJECTED", context, existing.id, { reason: "duplicate_email" });
    throw new HttpError(409, "An account with this email already exists");
  }
  const user = await prisma.user.create({
    data: {
      email: data.email,
      nickname: data.nickname,
      passwordHash: await hashPassword(data.password),
      resources: { create: { gold: 240, iron: 640, stone: 760, food: 900, crystal: 24 } },
      army: { create: { infantry: 25, cavalry: 8, siege: 2 } },
      buildings: { create: ["mine", "warehouse", "barracks", "tradingPost"].map((type) => ({ type })) },
    },
    select: { id: true, email: true, nickname: true },
  });
  await auditAuthEvent("REGISTERED", context, user.id);
  await createEmailVerification(user.id, user.email!, context);
  return user;
}

export async function authenticate(input: z.infer<typeof loginSchema>, context: AuthContext) {
  const data = loginSchema.parse(input);
  const user = await prisma.user.findUnique({ where: { email: data.email } });
  if (!user?.passwordHash || !(await verifyPassword(data.password, user.passwordHash))) {
    await auditAuthEvent("LOGIN_REJECTED", context, user?.id, { email: data.email });
    throw new HttpError(401, "Invalid email or password");
  }
  await auditAuthEvent("LOGIN_SUCCEEDED", context, user.id);
  return { id: user.id, email: user.email, nickname: user.nickname };
}

export async function createSession(userId: string, context: AuthContext) {
  const token = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.session.create({
    data: {
      userId,
      tokenHash: sessionTokenHash(token),
      csrfTokenHash: sessionTokenHash(csrfToken),
      expiresAt,
      userAgent: context.userAgent,
      ipAddress: context.ipAddress,
    },
  });
  return { token, csrfToken, expiresAt };
}

export async function createEmailVerification(userId: string, email: string, context: AuthContext) {
  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.emailVerificationToken.deleteMany({ where: { userId, usedAt: null } }),
    prisma.emailVerificationToken.create({ data: { userId, tokenHash: sessionTokenHash(token), expiresAt: new Date(Date.now() + VERIFICATION_TOKEN_HOURS * 60 * 60 * 1000) } }),
  ]);
  await deliverAccountEmail(email, "verify", token);
  await auditAuthEvent("EMAIL_VERIFICATION_REQUESTED", context, userId);
}

export async function resendEmailVerification(userId: string, context: AuthContext) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
  if (!user?.email) throw new HttpError(404, "Account not found");
  if (user.emailVerifiedAt) return;
  await createEmailVerification(userId, user.email, context);
}

export async function verifyEmail(input: z.infer<typeof verifyEmailSchema>, context: AuthContext) {
  const data = verifyEmailSchema.parse(input);
  const token = await prisma.emailVerificationToken.findUnique({ where: { tokenHash: sessionTokenHash(data.token) } });
  if (!token || token.usedAt || token.expiresAt <= new Date()) throw new HttpError(400, "This verification link is invalid or has expired");
  await prisma.$transaction([
    prisma.user.update({ where: { id: token.userId }, data: { emailVerifiedAt: new Date() } }),
    prisma.emailVerificationToken.update({ where: { id: token.id }, data: { usedAt: new Date() } }),
    prisma.emailVerificationToken.deleteMany({ where: { userId: token.userId, id: { not: token.id } } }),
  ]);
  await auditAuthEvent("EMAIL_VERIFIED", context, token.userId);
}

export async function requestPasswordReset(input: z.infer<typeof requestPasswordResetSchema>, context: AuthContext) {
  const data = requestPasswordResetSchema.parse(input);
  const user = await prisma.user.findUnique({ where: { email: data.email }, select: { id: true, email: true } });
  if (!user?.email) {
    await auditAuthEvent("PASSWORD_RESET_REQUESTED_UNKNOWN", context, undefined, { email: data.email });
    return;
  }
  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
    prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: sessionTokenHash(token), expiresAt: new Date(Date.now() + RESET_TOKEN_HOURS * 60 * 60 * 1000) } }),
  ]);
  await deliverAccountEmail(user.email, "reset", token);
  await auditAuthEvent("PASSWORD_RESET_REQUESTED", context, user.id);
}

export async function resetPassword(input: z.infer<typeof resetPasswordSchema>, context: AuthContext) {
  const data = resetPasswordSchema.parse(input);
  const token = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sessionTokenHash(data.token) } });
  if (!token || token.usedAt || token.expiresAt <= new Date()) throw new HttpError(400, "This password reset link is invalid or has expired");
  await prisma.$transaction([
    prisma.user.update({ where: { id: token.userId }, data: { passwordHash: await hashPassword(data.password) } }),
    prisma.passwordResetToken.update({ where: { id: token.id }, data: { usedAt: new Date() } }),
    prisma.passwordResetToken.deleteMany({ where: { userId: token.userId, id: { not: token.id } } }),
    prisma.session.deleteMany({ where: { userId: token.userId } }),
  ]);
  await auditAuthEvent("PASSWORD_RESET_COMPLETED", context, token.userId);
}

export async function listSessions(userId: string, currentTokenHash?: string) {
  const sessions = await prisma.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, createdAt: true, lastSeenAt: true, expiresAt: true, userAgent: true, ipAddress: true, tokenHash: true },
  });
  return sessions.map(({ tokenHash, ...session }) => ({ ...session, current: tokenHash === currentTokenHash }));
}

export async function revokeSession(userId: string, sessionId: string, context: AuthContext) {
  const result = await prisma.session.deleteMany({ where: { id: sessionId, userId } });
  if (!result.count) throw new HttpError(404, "Session not found");
  await auditAuthEvent("SESSION_REVOKED", context, userId, { sessionId });
}

export async function revokeOtherSessions(userId: string, currentTokenHash: string | undefined, context: AuthContext) {
  const result = await prisma.session.deleteMany({ where: { userId, ...(currentTokenHash ? { tokenHash: { not: currentTokenHash } } : {}) } });
  await auditAuthEvent("OTHER_SESSIONS_REVOKED", context, userId, { count: result.count });
  return result.count;
}
