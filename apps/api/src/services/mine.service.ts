import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { COMMAND_TYPES, hasResources, scaleCost, subtractResources, type ResourceBag, RESOURCE_TYPES } from "../domain/balance.js";
import { calculateProductionPerHour, settleUserResources } from "./production.service.js";
import { WORKER_TRAITS, type WorkerTrait } from "./workerTrait.service.js";

export const workerAssignmentSchema = z.object({ resource: z.enum(RESOURCE_TYPES) });
const OFFER_LIFETIME_MS = 12 * 60 * 60 * 1_000;

const RECRUIT_TEMPLATES: { name: string; grade: "COMMON" | "RARE" | "EPIC"; trait: WorkerTrait; miningPower: number; assignedResource: string }[] = [
  { name: "Doran", grade: "COMMON", trait: "iron_specialist", miningPower: 1, assignedResource: "iron" },
  { name: "Sera", grade: "COMMON", trait: "food_forager", miningPower: 1, assignedResource: "food" },
  { name: "Orrin", grade: "RARE", trait: "stone_mason", miningPower: 2, assignedResource: "stone" },
  { name: "Vela", grade: "RARE", trait: "gold_prospector", miningPower: 2, assignedResource: "gold" },
  { name: "Nix", grade: "RARE", trait: "crystal_scout", miningPower: 2, assignedResource: "crystal" },
  { name: "Kael", grade: "EPIC", trait: "veteran", miningPower: 3, assignedResource: "iron" },
];

function workerUpgradeCost(nextLevel: number) {
  return scaleCost({ gold: 30, iron: 40, food: 50 }, nextLevel);
}

function workerUpgradeDuration(level: number) {
  return Math.ceil(30 * Math.pow(1.25, Math.max(0, level - 1)));
}

function mineWorkerSlots(mineLevel: number) {
  return 2 + Math.max(1, mineLevel);
}

function recruitmentCost(grade: "COMMON" | "RARE" | "EPIC") {
  if (grade === "EPIC") return { goldCost: 280, foodCost: 130, crystalCost: 14 };
  if (grade === "RARE") return { goldCost: 140, foodCost: 90, crystalCost: 4 };
  return { goldCost: 70, foodCost: 50, crystalCost: 0 };
}

function traitDetails(trait?: string | null) {
  const definition = trait && trait in WORKER_TRAITS ? WORKER_TRAITS[trait as WorkerTrait] : undefined;
  return definition ? { id: trait, label: definition.label, description: definition.description } : undefined;
}

function templateOffset(userId: string) {
  return [...userId].reduce((total, character) => total + character.charCodeAt(0), 0) + Math.floor(Date.now() / OFFER_LIFETIME_MS);
}

async function availableOffers(userId: string) {
  const now = new Date();
  const active = await prisma.mineRecruitOffer.findMany({ where: { userId, expiresAt: { gt: now } }, orderBy: { createdAt: "asc" } });
  if (active.length) return active;
  await prisma.mineRecruitOffer.deleteMany({ where: { userId, expiresAt: { lte: now } } });
  const expiresAt = new Date(now.getTime() + OFFER_LIFETIME_MS);
  const offset = templateOffset(userId);
  return Promise.all([0, 1, 2].map((index) => {
    const template = RECRUIT_TEMPLATES[(offset + index) % RECRUIT_TEMPLATES.length];
    return prisma.mineRecruitOffer.create({
      data: { userId, ...template, ...recruitmentCost(template.grade), expiresAt },
    });
  }));
}

export async function getMineRecruitment(userId: string) {
  const [mine, workers, offers] = await Promise.all([
    prisma.userBuilding.findUnique({ where: { userId_type: { userId, type: "mine" } } }),
    prisma.mineWorker.count({ where: { userId } }),
    availableOffers(userId),
  ]);
  const slots = mineWorkerSlots(mine?.level ?? 1);
  return {
    slots,
    workers,
    availableSlots: Math.max(0, slots - workers),
    offers: offers.map((offer) => ({ ...offer, traitDetails: traitDetails(offer.trait) })),
  };
}

export async function getMineState(userId: string) {
  const [workers, productionPerHour, recruitment] = await Promise.all([
    prisma.mineWorker.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    calculateProductionPerHour(userId),
    getMineRecruitment(userId),
  ]);
  return {
    workers: workers.map((worker) => ({
      ...worker,
      traitDetails: traitDetails(worker.trait),
      nextUpgradeCost: workerUpgradeCost(worker.level + 1),
      upgradeDurationSec: workerUpgradeDuration(worker.level),
    })),
    recruitment,
    productionPerHour,
    nodes: [
      { id: "node_iron", resource: "iron", x: 610, y: 210 },
      { id: "node_stone", resource: "stone", x: 720, y: 390 },
      { id: "node_crystal", resource: "crystal", x: 500, y: 440 },
    ],
  };
}

export async function hireWorker(userId: string, offerId: string) {
  await settleUserResources(userId);
  return prisma.$transaction(async (tx) => {
    const [offer, mine, workerCount, stock] = await Promise.all([
      tx.mineRecruitOffer.findFirst({ where: { id: offerId, userId, expiresAt: { gt: new Date() } } }),
      tx.userBuilding.findUnique({ where: { userId_type: { userId, type: "mine" } } }),
      tx.mineWorker.count({ where: { userId } }),
      tx.userResource.findUnique({ where: { userId } }),
    ]);
    if (!offer) throw new Error("Recruitment offer expired or is unavailable");
    if (workerCount >= mineWorkerSlots(mine?.level ?? 1)) throw new Error("Upgrade the mine to open another crew slot");
    if (!stock || stock.gold < offer.goldCost || stock.food < offer.foodCost || stock.crystal < offer.crystalCost) throw new Error("Not enough command reserves to hire this worker");
    const worker = await tx.mineWorker.create({
      data: { userId, name: offer.name, grade: offer.grade, trait: offer.trait, miningPower: offer.miningPower, assignedResource: offer.assignedResource },
    });
    await tx.userResource.update({ where: { userId }, data: { gold: { decrement: offer.goldCost }, food: { decrement: offer.foodCost }, crystal: { decrement: offer.crystalCost } } });
    await tx.mineRecruitOffer.delete({ where: { id: offer.id } });
    return worker;
  });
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
      data: { userId, type: COMMAND_TYPES.UPGRADE_WORKER, payloadJson: { workerId, workerName: worker.name, nextLevel, cost, durationSec }, finishesAt: new Date(Date.now() + durationSec * 1_000) },
    });
  });
}
