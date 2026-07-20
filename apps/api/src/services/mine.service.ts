import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { COMMAND_TYPES, hasResources, scaleCost, subtractResources, type ResourceBag, RESOURCE_TYPES } from "../domain/balance.js";
import { calculateProductionPerHour, settleUserResources } from "./production.service.js";

export const workerAssignmentSchema = z.object({ resource: z.enum(RESOURCE_TYPES) });

function workerUpgradeCost(nextLevel: number) {
  return scaleCost({ gold: 30, iron: 40, food: 50 }, nextLevel);
}

function workerUpgradeDuration(level: number) {
  return Math.ceil(30 * Math.pow(1.25, Math.max(0, level - 1)));
}

export async function getMineState(userId: string) {
  const [workers, productionPerHour] = await Promise.all([
    prisma.mineWorker.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    calculateProductionPerHour(userId),
  ]);
  return {
    workers: workers.map((worker) => ({
      ...worker,
      nextUpgradeCost: workerUpgradeCost(worker.level + 1),
      upgradeDurationSec: workerUpgradeDuration(worker.level),
    })),
    productionPerHour,
    nodes: [
      { id: "node_iron", resource: "iron", x: 610, y: 210 },
      { id: "node_stone", resource: "stone", x: 720, y: 390 },
      { id: "node_crystal", resource: "crystal", x: 500, y: 440 },
    ],
  };
}

export async function assignWorker(userId: string, workerId: string, resource: z.infer<typeof workerAssignmentSchema>["resource"]) {
  await settleUserResources(userId);
  const worker = await prisma.mineWorker.findFirst({ where: { id: workerId, userId } });
  if (!worker) throw new Error("Worker not found");
  return prisma.mineWorker.update({ where: { id: workerId }, data: { assignedResource: resource } });
}

export async function upgradeWorker(userId: string, workerId: string) {
  const stock = await settleUserResources(userId);
  const worker = await prisma.mineWorker.findFirst({ where: { id: workerId, userId } });
  if (!worker) throw new Error("Worker not found");
  const running = await prisma.gameCommand.findFirst({ where: { userId, type: COMMAND_TYPES.UPGRADE_WORKER, status: "RUNNING", payloadJson: { path: ["workerId"], equals: workerId } } });
  if (running) throw new Error("This worker is already training");

  const nextLevel = worker.level + 1;
  const cost = workerUpgradeCost(nextLevel);
  const current: ResourceBag = { gold: stock.gold, iron: stock.iron, stone: stock.stone, food: stock.food, crystal: stock.crystal };
  if (!hasResources(current, cost)) throw new Error("Not enough command reserves to train this worker");
  const durationSec = workerUpgradeDuration(worker.level);

  return prisma.$transaction(async (tx) => {
    await tx.userResource.update({ where: { userId }, data: subtractResources(current, cost) });
    return tx.gameCommand.create({
      data: {
        userId,
        type: COMMAND_TYPES.UPGRADE_WORKER,
        payloadJson: { workerId, workerName: worker.name, nextLevel, cost, durationSec },
        finishesAt: new Date(Date.now() + durationSec * 1_000),
      },
    });
  });
}
