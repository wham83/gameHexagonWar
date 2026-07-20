import { z } from "zod";
import { RESEARCH_DEFS, scaleCost, type ResearchType } from "../domain/balance.js";
import { prisma } from "../lib/prisma.js";
import { settleUserResources } from "./production.service.js";

const researchTypes = Object.keys(RESEARCH_DEFS) as [ResearchType, ...ResearchType[]];
export const researchTypeSchema = z.enum(researchTypes);

export async function listResearch(userId: string) {
  const rows = await prisma.userResearch.findMany({ where: { userId } });
  return researchTypes.map((type) => {
    const level = rows.find((row) => row.type === type)?.level ?? 0;
    const def = RESEARCH_DEFS[type];
    return { type, label: def.label, description: def.description, level, nextCost: scaleCost(def.baseCost, level + 1), durationSec: Math.ceil(def.durationSec * Math.pow(1.25, level)) };
  });
}

export async function startResearch(userId: string, type: ResearchType) {
  await settleUserResources(userId);
  const def = RESEARCH_DEFS[type];
  return prisma.$transaction(async (tx) => {
    const [research, stock, running] = await Promise.all([
      tx.userResearch.upsert({ where: { userId_type: { userId, type } }, update: {}, create: { userId, type } }),
      tx.userResource.findUnique({ where: { userId } }),
      tx.gameCommand.count({ where: { userId, type: "RESEARCH", status: "RUNNING" } }),
    ]);
    if (!stock) throw new Error("User resources not found");
    if (running > 0) throw new Error("Complete the current research project first");
    const nextLevel = research.level + 1;
    const cost = scaleCost(def.baseCost, nextLevel);
    for (const [resource, amount] of Object.entries(cost)) {
      if (stock[resource as keyof typeof def.baseCost] < (amount ?? 0)) throw new Error(`Not enough ${resource}`);
    }
    await tx.userResource.update({
      where: { userId },
      data: Object.fromEntries(Object.entries(cost).map(([resource, amount]) => [resource, { decrement: amount }])),
    });
    const durationSec = Math.ceil(def.durationSec * Math.pow(1.25, research.level));
    return tx.gameCommand.create({
      data: { userId, type: "RESEARCH", payloadJson: { researchType: type, nextLevel, cost, durationSec }, finishesAt: new Date(Date.now() + durationSec * 1000) },
    });
  });
}
