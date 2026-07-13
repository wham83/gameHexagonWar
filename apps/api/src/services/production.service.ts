import type { UserBuilding, UserResource } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { BASE_PRODUCTION_PER_HOUR, EMPTY_RESOURCES, RESOURCE_TYPES, type ResourceBag } from "../domain/balance.js";

function toBag(resource: UserResource): ResourceBag {
  return {
    gold: resource.gold,
    iron: resource.iron,
    stone: resource.stone,
    food: resource.food,
    crystal: resource.crystal,
  };
}

function resourceUpdate(bag: ResourceBag) {
  return {
    gold: Math.floor(bag.gold),
    iron: Math.floor(bag.iron),
    stone: Math.floor(bag.stone),
    food: Math.floor(bag.food),
    crystal: Math.floor(bag.crystal),
  };
}

export async function calculateProductionPerHour(userId: string): Promise<ResourceBag> {
  const [buildings, workers, ownedRegions] = await Promise.all([
    prisma.userBuilding.findMany({ where: { userId } }),
    prisma.mineWorker.findMany({ where: { userId } }),
    prisma.regionOwnership.findMany({ where: { userId }, include: { region: true } }),
  ]);

  const mine = buildings.find((building: UserBuilding) => building.type === "mine");
  const mineBonus = (mine?.level ?? 1) * 0.15;
  const workerPower = workers.reduce((sum, worker) => sum + worker.miningPower * worker.level, 0);
  const workerBonus = Math.min(0.75, workerPower * 0.03);
  const regionBonus = { ...EMPTY_RESOURCES };

  for (const ownership of ownedRegions) {
    const resource = ownership.region.mainResource as keyof ResourceBag;
    if (RESOURCE_TYPES.includes(resource)) {
      regionBonus[resource] += ownership.region.baseProductionModifier - 1;
    }
  }

  return RESOURCE_TYPES.reduce((acc, resource) => {
    acc[resource] = Math.round(BASE_PRODUCTION_PER_HOUR[resource] * (1 + mineBonus + workerBonus + regionBonus[resource]));
    return acc;
  }, { ...EMPTY_RESOURCES });
}

export async function settleUserResources(userId: string): Promise<UserResource & { productionPerHour: ResourceBag }> {
  const resource = await prisma.userResource.findUnique({ where: { userId } });
  if (!resource) throw new Error("User resources not found");

  const now = new Date();
  const elapsedSec = Math.max(0, (now.getTime() - resource.lastCalculatedAt.getTime()) / 1000);
  const productionPerHour = await calculateProductionPerHour(userId);
  const current = toBag(resource);

  const settled = RESOURCE_TYPES.reduce((acc, type) => {
    acc[type] = current[type] + (productionPerHour[type] / 3600) * elapsedSec;
    return acc;
  }, { ...EMPTY_RESOURCES });

  const updated = await prisma.userResource.update({
    where: { userId },
    data: {
      ...resourceUpdate(settled),
      lastCalculatedAt: now,
    },
  });

  return { ...updated, productionPerHour };
}

export function serializeResources(resource: UserResource & { productionPerHour: ResourceBag }) {
  return {
    gold: resource.gold,
    iron: resource.iron,
    stone: resource.stone,
    food: resource.food,
    crystal: resource.crystal,
    productionPerHour: resource.productionPerHour,
    lastCalculatedAt: resource.lastCalculatedAt,
  };
}
