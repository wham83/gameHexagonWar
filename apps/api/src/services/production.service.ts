import type { UserBuilding, UserResource } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { BASE_PRODUCTION_PER_HOUR, EMPTY_RESOURCES, RESOURCE_TYPES, type ResourceBag } from "../domain/balance.js";
import { storageCapacity, storageTotal } from "./storage.service.js";
import { getSuppliedRegionIds } from "./supply.service.js";
import { settleArmyUpkeep } from "./upkeep.service.js";
import { traitPower } from "./workerTrait.service.js";

function toBag(resource: UserResource): ResourceBag {
  return {
    gold: resource.gold,
    iron: resource.iron,
    stone: resource.stone,
    food: resource.food,
    crystal: resource.crystal,
  };
}

function carryBag(value: unknown): ResourceBag {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return RESOURCE_TYPES.reduce((carry, type) => {
    carry[type] = Math.max(0, Number(source[type] ?? 0));
    return carry;
  }, { ...EMPTY_RESOURCES });
}

export async function calculateProductionPerHour(userId: string): Promise<ResourceBag> {
  const [buildings, workers, ownedRegions, research] = await Promise.all([
    prisma.userBuilding.findMany({ where: { userId } }),
    prisma.mineWorker.findMany({ where: { userId } }),
    prisma.regionOwnership.findMany({ where: { userId }, include: { region: true } }),
    prisma.userResearch.findUnique({ where: { userId_type: { userId, type: "metallurgy" } } }),
  ]);

  const mine = buildings.find((building: UserBuilding) => building.type === "mine");
  const supplied = await getSuppliedRegionIds(userId);
  const mineBonus = (mine?.level ?? 1) * 0.15;
  const metallurgyBonus = (research?.level ?? 0) * 0.05;
  const workerPowerByResource = RESOURCE_TYPES.reduce((totals, resource) => {
    totals[resource] = workers.filter((worker) => worker.assignedResource === resource).reduce((sum, worker) => sum + traitPower(worker, resource), 0);
    return totals;
  }, { ...EMPTY_RESOURCES });

  return ownedRegions.reduce((total, ownership) => {
    if (!supplied.has(ownership.regionId)) return total;
    const resource = ownership.region.mainResource as keyof ResourceBag;
    if (!RESOURCE_TYPES.includes(resource)) return total;
    const workerBonus = Math.min(0.75, workerPowerByResource[resource] * 0.03);
    const extractorBonus = ownership.specialization === "extractor" ? ownership.specializationLevel * 0.5 : 0;
    total[resource] += Math.round(BASE_PRODUCTION_PER_HOUR[resource] * ownership.region.baseProductionModifier * (1 + mineBonus + workerBonus + metallurgyBonus + extractorBonus));
    return total;
  }, { ...EMPTY_RESOURCES });
}

export async function getResourceSummary(userId: string): Promise<UserResource & { productionPerHour: ResourceBag; stored: ResourceBag; pending: ResourceBag }> {
  const [resource, productionPerHour, storages] = await Promise.all([
    prisma.userResource.findUnique({ where: { userId } }),
    calculateProductionPerHour(userId),
    prisma.regionStorage.findMany({ where: { region: { ownership: { userId } } } }),
  ]);
  if (!resource) throw new Error("User resources not found");

  const elapsedSec = Math.max(0, (Date.now() - resource.lastCalculatedAt.getTime()) / 1000);
  const stored = storages.reduce((total, storage) => {
    for (const type of RESOURCE_TYPES) total[type] += storage[type];
    return total;
  }, { ...EMPTY_RESOURCES });
  const pending = storages.reduce((total, storage) => {
    const carry = carryBag(storage.productionCarry);
    for (const type of RESOURCE_TYPES) total[type] += carry[type];
    return total;
  }, { ...EMPTY_RESOURCES });
  // Reading never writes. This is only a projected value for the UI; the same
  // production is persisted when a player spends resources or by the worker.
  for (const type of RESOURCE_TYPES) pending[type] += (productionPerHour[type] / 3600) * elapsedSec;
  return { ...resource, productionPerHour, stored, pending };
}

export async function settleActiveUsers() {
  const sessions = await prisma.session.findMany({
    where: { expiresAt: { gt: new Date() } },
    distinct: ["userId"],
    select: { userId: true },
    take: 250,
  });
  for (const session of sessions) await settleUserResources(session.userId);
  return sessions.length;
}

export async function settleUserResources(userId: string): Promise<UserResource & { productionPerHour: ResourceBag; stored: ResourceBag; pending: ResourceBag }> {
  const resource = await prisma.userResource.findUnique({ where: { userId } });
  if (!resource) throw new Error("User resources not found");

  const now = new Date();
  const elapsedSec = Math.max(0, (now.getTime() - resource.lastCalculatedAt.getTime()) / 1000);
  const [buildings, workers, ownerships, research] = await Promise.all([
    prisma.userBuilding.findMany({ where: { userId } }),
    prisma.mineWorker.findMany({ where: { userId } }),
    prisma.regionOwnership.findMany({ where: { userId }, include: { region: { include: { storage: true } } } }),
    prisma.userResearch.findMany({ where: { userId } }),
  ]);
  const mine = buildings.find((building) => building.type === "mine");
  const supplied = await getSuppliedRegionIds(userId);
  const warehouse = buildings.find((building) => building.type === "warehouse");
  const metallurgyLevel = research.find((row) => row.type === "metallurgy")?.level ?? 0;
  const logisticsLevel = research.find((row) => row.type === "logistics")?.level ?? 0;
  const mineBonus = (mine?.level ?? 1) * 0.15;
  const workerPowerByResource = RESOURCE_TYPES.reduce((totals, type) => {
    totals[type] = workers.filter((worker) => worker.assignedResource === type).reduce((sum, worker) => sum + traitPower(worker, type), 0);
    return totals;
  }, { ...EMPTY_RESOURCES });
  const productionPerHour = { ...EMPTY_RESOURCES };
  const autoHauled = { ...EMPTY_RESOURCES };

  for (const ownership of ownerships) {
    if (!supplied.has(ownership.regionId)) continue;
    const type = ownership.region.mainResource as keyof ResourceBag;
    if (!RESOURCE_TYPES.includes(type)) continue;
    const workerBonus = Math.min(0.75, workerPowerByResource[type] * 0.03);
    const extractorBonus = ownership.specialization === "extractor" ? ownership.specializationLevel * 0.5 : 0;
    const perHour = Math.round(BASE_PRODUCTION_PER_HOUR[type] * ownership.region.baseProductionModifier * (1 + mineBonus + workerBonus + metallurgyLevel * 0.05 + extractorBonus));
    productionPerHour[type] += perHour;
    const storage = ownership.region.storage ?? await prisma.regionStorage.create({ data: { regionId: ownership.regionId } });
    const carry = carryBag(storage.productionCarry);
    const accumulated = carry[type] + (perHour / 3600) * elapsedSec;
    const generated = Math.floor(accumulated);
    const freeSpace = Math.max(0, storageCapacity(ownership.defenseLevel, logisticsLevel, warehouse?.level ?? 1) - storageTotal(storage));
    const deposited = Math.min(generated, freeSpace);
    // Fractional production is persisted with the sector, so frequent UI
    // polling cannot erase it before it becomes a whole cargo unit.
    carry[type] = freeSpace > 0 ? accumulated - deposited : 0;
    const nextStorage = await prisma.regionStorage.update({
      where: { id: storage.id },
      data: { productionCarry: carry, ...(deposited > 0 ? { [type]: { increment: deposited } } : {}) },
    });
    // Logistics turns a nearly full sector into a dependable supply line. It
    // moves only native cargo and leaves a reserve for defense or trade orders.
    const nextUsed = storageTotal(nextStorage);
    const capacity = storageCapacity(ownership.defenseLevel, logisticsLevel, warehouse?.level ?? 1);
    if (ownership.autoHaulEnabled && logisticsLevel >= 1 && nextUsed >= capacity * 0.8) {
      const hauled = Math.min(nextStorage[type], Math.max(1, Math.floor(capacity * 0.25)));
      if (hauled > 0) {
        await prisma.regionStorage.update({ where: { id: storage.id }, data: { [type]: { decrement: hauled } } });
        autoHauled[type] += hauled;
      }
    }
  }

  const updated = await prisma.userResource.update({
    where: { userId },
    data: {
      lastCalculatedAt: now,
      ...Object.fromEntries(RESOURCE_TYPES.filter((type) => autoHauled[type] > 0).map((type) => [type, { increment: autoHauled[type] }])),
    },
  });
  const upkeep = await settleArmyUpkeep(userId, now);
  const storages = await prisma.regionStorage.findMany({ where: { region: { ownership: { userId } } } });
  const stored = storages.reduce((total, storage) => {
    for (const type of RESOURCE_TYPES) total[type] += storage[type];
    return total;
  }, { ...EMPTY_RESOURCES });
  const pending = storages.reduce((total, storage) => {
    const carry = carryBag(storage.productionCarry);
    for (const type of RESOURCE_TYPES) total[type] += carry[type];
    return total;
  }, { ...EMPTY_RESOURCES });
  return { ...upkeep.resource, productionPerHour, stored, pending };
}

export function serializeResources(resource: UserResource & { productionPerHour: ResourceBag; stored: ResourceBag; pending: ResourceBag }) {
  const reserves = toBag(resource);
  return {
    gold: reserves.gold + resource.stored.gold + resource.pending.gold,
    iron: reserves.iron + resource.stored.iron + resource.pending.iron,
    stone: reserves.stone + resource.stored.stone + resource.pending.stone,
    food: reserves.food + resource.stored.food + resource.pending.food,
    crystal: reserves.crystal + resource.stored.crystal + resource.pending.crystal,
    reserves,
    stored: resource.stored,
    pending: resource.pending,
    productionPerHour: resource.productionPerHour,
    lastCalculatedAt: resource.lastCalculatedAt,
  };
}
