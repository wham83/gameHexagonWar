import type { RegionStorage } from "@prisma/client";
import { BASE_PRODUCTION_PER_HOUR, EMPTY_RESOURCES, RESOURCE_TYPES, type ResourceBag, type ResourceType } from "../domain/balance.js";
import { prisma } from "../lib/prisma.js";
import { settleUserResources } from "./production.service.js";
import { getSuppliedRegionIds } from "./supply.service.js";
import { traitPower } from "./workerTrait.service.js";

export function storageBag(storage: Pick<RegionStorage, ResourceType>): ResourceBag {
  return {
    gold: storage.gold,
    iron: storage.iron,
    stone: storage.stone,
    food: storage.food,
    crystal: storage.crystal,
  };
}

export function storageTotal(storage: Pick<RegionStorage, ResourceType>) {
  return RESOURCE_TYPES.reduce((total, resource) => total + storage[resource], 0);
}

export function storageCapacity(defenseLevel: number, logisticsLevel = 0, warehouseLevel = 1) {
  return 1_200 + defenseLevel * 800 + logisticsLevel * 400 + Math.max(1, warehouseLevel) * 1_000;
}

export function serializeStorage(storage: Pick<RegionStorage, ResourceType>, capacity: number) {
  return { ...storageBag(storage), capacity, used: storageTotal(storage) };
}

export async function listOwnedRegionStorage(userId: string) {
  const [ownerships, research, buildings, workers, supplied] = await Promise.all([
    prisma.regionOwnership.findMany({
    where: { userId },
    include: { region: { include: { storage: true } } },
    orderBy: { claimedAt: "asc" },
    }),
    prisma.userResearch.findMany({ where: { userId, type: { in: ["logistics", "metallurgy"] } } }),
    prisma.userBuilding.findMany({ where: { userId, type: { in: ["mine", "warehouse"] } } }),
    prisma.mineWorker.findMany({ where: { userId } }),
    getSuppliedRegionIds(userId),
  ]);
  const logisticsLevel = research.find((row) => row.type === "logistics")?.level ?? 0;
  const metallurgyLevel = research.find((row) => row.type === "metallurgy")?.level ?? 0;
  const warehouseLevel = buildings.find((building) => building.type === "warehouse")?.level ?? 1;
  const mineLevel = buildings.find((building) => building.type === "mine")?.level ?? 1;
  const workerPower = RESOURCE_TYPES.reduce((total, resource) => {
    total[resource] = workers.filter((worker) => worker.assignedResource === resource).reduce((sum, worker) => sum + traitPower(worker, resource), 0);
    return total;
  }, { ...EMPTY_RESOURCES });

  return Promise.all(ownerships.map(async (ownership) => {
    const storage = ownership.region.storage ?? await prisma.regionStorage.create({ data: { regionId: ownership.regionId } });
    const resource = ownership.region.mainResource as ResourceType;
    const workerBonus = RESOURCE_TYPES.includes(resource) ? Math.min(0.75, workerPower[resource] * 0.03) : 0;
    const extractorBonus = ownership.specialization === "extractor" ? ownership.specializationLevel * 0.5 : 0;
    const productionPerHour = supplied.has(ownership.regionId) && RESOURCE_TYPES.includes(resource)
      ? Math.round(BASE_PRODUCTION_PER_HOUR[resource] * ownership.region.baseProductionModifier * (1 + mineLevel * 0.15 + workerBonus + metallurgyLevel * 0.05 + extractorBonus))
      : 0;
    return {
      regionId: ownership.regionId,
      regionName: ownership.region.name,
      mainResource: ownership.region.mainResource,
      defenseLevel: ownership.defenseLevel,
      specialization: ownership.specialization,
      specializationLevel: ownership.specializationLevel,
      autoHaulEnabled: ownership.autoHaulEnabled,
      isSupplied: supplied.has(ownership.regionId),
      productionPerHour,
      ...serializeStorage(storage, storageCapacity(ownership.defenseLevel, logisticsLevel, warehouseLevel)),
    };
  }));
}

export async function moveRegionCargo(userId: string, input: { regionId: string; resource: ResourceType; amount: number; direction: "deposit" | "withdraw" }) {
  await settleUserResources(userId);

  return prisma.$transaction(async (tx) => {
    const [ownership, logistics, warehouse] = await Promise.all([
      tx.regionOwnership.findFirst({
      where: { userId, regionId: input.regionId },
      include: { region: { include: { storage: true } } },
      }),
      tx.userResearch.findUnique({ where: { userId_type: { userId, type: "logistics" } } }),
      tx.userBuilding.findUnique({ where: { userId_type: { userId, type: "warehouse" } } }),
    ]);
    if (!ownership) throw new Error("Cargo can only be moved through one of your sectors");

    const storage = ownership.region.storage ?? await tx.regionStorage.create({ data: { regionId: input.regionId } });
    const stock = await tx.userResource.findUnique({ where: { userId } });
    if (!stock) throw new Error("User resources not found");

    if (input.direction === "deposit") {
      if (stock[input.resource] < input.amount) throw new Error(`Not enough ${input.resource}`);
      if (storageTotal(storage) + input.amount > storageCapacity(ownership.defenseLevel, logistics?.level ?? 0, warehouse?.level ?? 1)) throw new Error("Sector storage is full");
      await tx.userResource.update({ where: { userId }, data: { [input.resource]: { decrement: input.amount } } });
      await tx.regionStorage.update({ where: { id: storage.id }, data: { [input.resource]: { increment: input.amount } } });
    } else {
      if (storage[input.resource] < input.amount) throw new Error(`Not enough ${input.resource} in this sector`);
      await tx.regionStorage.update({ where: { id: storage.id }, data: { [input.resource]: { decrement: input.amount } } });
      await tx.userResource.update({ where: { userId }, data: { [input.resource]: { increment: input.amount } } });
    }

    const next = { ...storage, [input.resource]: storage[input.resource] + (input.direction === "deposit" ? input.amount : -input.amount) };
    return serializeStorage(next, storageCapacity(ownership.defenseLevel, logistics?.level ?? 0, warehouse?.level ?? 1));
  });
}
