import { Router } from "express";
import type { Response } from "express";
import { asyncRoute, getSessionUser, SESSION_COOKIE, sessionTokenHash } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { authenticate, createSession, loginSchema, register, registerSchema } from "../services/auth.service.js";

export const authRouter = Router();
const isProduction = process.env.NODE_ENV === "production";

function setSessionCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    expires: expiresAt,
    path: "/",
  });
}

authRouter.post("/register", asyncRoute(async (req, res) => {
  const user = await register(registerSchema.parse(req.body));
  const session = await createSession(user.id);
  setSessionCookie(res, session.token, session.expiresAt);
  res.status(201).json(user);
}));

authRouter.post("/login", asyncRoute(async (req, res) => {
  const user = await authenticate(loginSchema.parse(req.body));
  const session = await createSession(user.id);
  setSessionCookie(res, session.token, session.expiresAt);
  res.json(user);
}));

authRouter.get("/me", asyncRoute(async (req, res) => {
  const user = await getSessionUser(req);
  res.status(user ? 200 : 401).json(user ?? { error: "Authentication required" });
}));

authRouter.post("/logout", asyncRoute(async (req, res) => {
  const token = req.headers.cookie?.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sessionTokenHash(decodeURIComponent(token)) } });
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: "lax", secure: isProduction, path: "/" });
  res.status(204).end();
}));
