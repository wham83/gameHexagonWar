import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { COMMAND_TYPES } from "../domain/balance.js";

export const attackRegionSchema = z.object({
  regionId: z.string(),
  infantry: z.number().int().min(0).default(10),
  cavalry: z.number().int().min(0).default(0),
  siege: z.number().int().min(0).default(0),
});

export const tradeSendSchema = z.object({
  fromRegionId: z.string(),
  toRegionId: z.string(),
  resource: z.enum(["gold", "iron", "stone", "food", "crystal"]),
  amount: z.number().int().positive(),
});

export async function listRegions() {
  return prisma.region.findMany({
    include: { ownership: { include: { user: { select: { id: true, nickname: true } } } } },
    orderBy: [{ y: "asc" }, { x: "asc" }],
  });
}

export async function claimRegion(userId: string, regionId: string) {
  const region = await prisma.region.findUnique({ where: { id: regionId }, include: { ownership: true } });
  if (!region) throw new Error("Region not found");
  if (region.ownership) throw new Error("Region is already owned");

  return prisma.gameCommand.create({
    data: {
      userId,
      type: COMMAND_TYPES.CLAIM_EMPTY_REGION,
      payloadJson: { regionId },
      finishesAt: new Date(Date.now() + 30_000),
    },
  });
}

export async function attackRegion(userId: string, input: z.infer<typeof attackRegionSchema>) {
  const payload = attackRegionSchema.parse(input);
  return prisma.gameCommand.create({
    data: {
      userId,
      type: COMMAND_TYPES.ATTACK_REGION,
      payloadJson: payload,
      finishesAt: new Date(Date.now() + 45_000),
    },
  });
}

export async function tradeSend(userId: string, input: z.infer<typeof tradeSendSchema>) {
  const payload = tradeSendSchema.parse(input);
  return prisma.gameCommand.create({
    data: {
      userId,
      type: COMMAND_TYPES.TRADE_SEND,
      payloadJson: payload,
      finishesAt: new Date(Date.now() + 40_000),
    },
  });
}
