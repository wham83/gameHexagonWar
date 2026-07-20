import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { HttpError, sessionTokenHash } from "../lib/http.js";

const scrypt = promisify(scryptCallback);
const SESSION_DAYS = 30;

export const registerSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128),
  nickname: z.string().trim().min(2).max(24),
});

export const loginSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
});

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

export async function register(input: z.infer<typeof registerSchema>) {
  const data = registerSchema.parse(input);
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) throw new HttpError(409, "An account with this email already exists");
  return prisma.user.create({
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
}

export async function authenticate(input: z.infer<typeof loginSchema>) {
  const data = loginSchema.parse(input);
  const user = await prisma.user.findUnique({ where: { email: data.email } });
  if (!user?.passwordHash || !(await verifyPassword(data.password, user.passwordHash))) {
    throw new HttpError(401, "Invalid email or password");
  }
  return { id: user.id, email: user.email, nickname: user.nickname };
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.session.create({ data: { userId, tokenHash: sessionTokenHash(token), expiresAt } });
  return { token, expiresAt };
}
