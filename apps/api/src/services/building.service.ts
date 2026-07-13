import { prisma } from "../lib/prisma.js";
import { BUILDING_DEFS, COMMAND_TYPES, hasResources, scaleCost, subtractResources, type BuildingType, type ResourceBag } from "../domain/balance.js";
import { settleUserResources } from "./production.service.js";

export async function listBuildings(userId: string) {
  const buildings = await prisma.userBuilding.findMany({ where: { userId }, orderBy: { type: "asc" } });
  return buildings.map((building) => {
    const type = building.type as BuildingType;
    const def = BUILDING_DEFS[type];
    const nextLevel = building.level + 1;
    return {
      ...building,
      label: def.label,
      nextCost: scaleCost(def.baseCost, nextLevel),
      durationSec: Math.ceil(def.baseDurationSec * Math.pow(1.25, building.level - 1)),
    };
  });
}

export async function upgradeBuilding(userId: string, type: BuildingType) {
  const def = BUILDING_DEFS[type];
  if (!def) throw new Error(`Unknown building type: ${type}`);

  const resource = await settleUserResources(userId);
  const building = await prisma.userBuilding.upsert({
    where: { userId_type: { userId, type } },
    update: {},
    create: { userId, type, level: 1 },
  });
  const nextLevel = building.level + 1;
  const cost = scaleCost(def.baseCost, nextLevel);
  const current: ResourceBag = {
    gold: resource.gold,
    iron: resource.iron,
    stone: resource.stone,
    food: resource.food,
    crystal: resource.crystal,
  };

  if (!hasResources(current, cost)) {
    throw new Error("Not enough resources");
  }

  const afterCost = subtractResources(current, cost);
  const finishesAt = new Date(Date.now() + Math.ceil(def.baseDurationSec * Math.pow(1.25, building.level - 1)) * 1000);

  return prisma.$transaction(async (tx) => {
    await tx.userResource.update({
      where: { userId },
      data: afterCost,
    });

    return tx.gameCommand.create({
      data: {
        userId,
        type: COMMAND_TYPES.BUILDING_UPGRADE,
        payloadJson: { buildingType: type, nextLevel },
        finishesAt,
      },
    });
  });
}
