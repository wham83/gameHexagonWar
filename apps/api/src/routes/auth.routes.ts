import { Router } from "express";
import type { Request, Response } from "express";
import { authRateLimit } from "../lib/authRateLimit.js";
import { asyncRoute, CSRF_COOKIE, getSessionTokenHash, getSessionUser, getUserId, HttpError, requestContext, SESSION_COOKIE, sessionTokenHash } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import {
  authenticate,
  createSession,
  listSessions,
  loginSchema,
  register,
  registerSchema,
  requestPasswordReset,
  requestPasswordResetSchema,
  resendEmailVerification,
  resetPassword,
  resetPasswordSchema,
  revokeOtherSessions,
  revokeSession,
  verifyEmail,
  verifyEmailSchema,
} from "../services/auth.service.js";

export const authRouter = Router();
const isProduction = process.env.NODE_ENV === "production";
const cookieOptions = { sameSite: "lax" as const, secure: isProduction, path: "/" };

function setSessionCookies(res: Response, token: string, csrfToken: string, expiresAt: Date) {
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions, httpOnly: true, expires: expiresAt });
  res.cookie(CSRF_COOKIE, csrfToken, { ...cookieOptions, httpOnly: false, expires: expiresAt });
}

function clearSessionCookies(res: Response) {
  res.clearCookie(SESSION_COOKIE, { ...cookieOptions, httpOnly: true });
  res.clearCookie(CSRF_COOKIE, { ...cookieOptions, httpOnly: false });
}

authRouter.post("/register", authRateLimit("register", 5, 60 * 60_000), asyncRoute(async (req, res) => {
  const context = requestContext(req);
  const user = await register(registerSchema.parse(req.body), context);
  const session = await createSession(user.id, context);
  setSessionCookies(res, session.token, session.csrfToken, session.expiresAt);
  res.status(201).json(user);
}));

authRouter.post("/login", authRateLimit("login", 12, 10 * 60_000), asyncRoute(async (req, res) => {
  const context = requestContext(req);
  const user = await authenticate(loginSchema.parse(req.body), context);
  const session = await createSession(user.id, context);
  setSessionCookies(res, session.token, session.csrfToken, session.expiresAt);
  res.json(user);
}));

authRouter.post("/request-password-reset", authRateLimit("password-reset", 5, 60 * 60_000), asyncRoute(async (req, res) => {
  await requestPasswordReset(requestPasswordResetSchema.parse(req.body), requestContext(req));
  // Keep this response identical for existing and unknown accounts.
  res.status(202).json({ message: "If an account exists for that email, a reset link has been sent." });
}));

authRouter.post("/reset-password", authRateLimit("password-reset-complete", 10, 60 * 60_000), asyncRoute(async (req, res) => {
  await resetPassword(resetPasswordSchema.parse(req.body), requestContext(req));
  res.status(204).end();
}));

authRouter.post("/verify-email", authRateLimit("verify-email", 12, 60 * 60_000), asyncRoute(async (req, res) => {
  await verifyEmail(verifyEmailSchema.parse(req.body), requestContext(req));
  res.status(204).end();
}));

authRouter.get("/me", asyncRoute(async (req, res) => {
  const user = await getSessionUser(req);
  res.status(user ? 200 : 401).json(user ?? { error: "Authentication required" });
}));

authRouter.post("/resend-verification", authRateLimit("resend-verification", 5, 60 * 60_000), asyncRoute(async (req, res) => {
  const userId = await getUserId(req);
  await resendEmailVerification(userId, requestContext(req));
  res.status(202).json({ message: "If your email is unverified, a new verification link has been sent." });
}));

authRouter.get("/sessions", asyncRoute(async (req, res) => {
  const userId = await getUserId(req);
  res.json(await listSessions(userId, getSessionTokenHash(req)));
}));

authRouter.delete("/sessions/:sessionId", asyncRoute(async (req, res) => {
  const userId = await getUserId(req);
  const sessionId = req.params.sessionId;
  const current = getSessionTokenHash(req);
  const session = await prisma.session.findFirst({ where: { id: sessionId, userId }, select: { tokenHash: true } });
  if (!session) throw new HttpError(404, "Session not found");
  await revokeSession(userId, sessionId, requestContext(req));
  if (session.tokenHash === current) clearSessionCookies(res);
  res.status(204).end();
}));

authRouter.post("/sessions/revoke-others", asyncRoute(async (req, res) => {
  const userId = await getUserId(req);
  const count = await revokeOtherSessions(userId, getSessionTokenHash(req), requestContext(req));
  res.json({ revoked: count });
}));

authRouter.post("/logout", asyncRoute(async (req, res) => {
  const tokenHash = getSessionTokenHash(req);
  if (tokenHash) await prisma.session.deleteMany({ where: { tokenHash } });
  clearSessionCookies(res);
  res.status(204).end();
}));
