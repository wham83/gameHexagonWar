import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { COMMAND_TYPES, SPECIALIZATION_DEFS, scaleCost, type ResourceBag, type SpecializationType } from "../domain/balance.js";
import { armyFromPayload, assertArmyAvailable, toArmyBag } from "./army.service.js";
import { settleUserResources } from "./production.service.js";
import { areAdjacent, hexDistance, suppliedRegionIds } from "./supply.service.js";
import { contractForTrade, contractsForOwner } from "./tradeContract.service.js";

const CLAIM_COST: Partial<ResourceBag> = { gold: 20, iron: 50, food: 35 };

export const attackRegionSchema = z.object({
  regionId: z.string(),
  infantry: z.number().int().min(0).default(10),
  cavalry: z.number().int().min(0).default(0),
  siege: z.number().int().min(0).default(0),
}).refine((value) => value.infantry + value.cavalry + value.siege > 0, { message: "Send at least one unit" });

export const tradeSendSchema = z.object({
  fromRegionId: z.string(),
  toRegionId: z.string(),
  resource: z.enum(["gold", "iron", "stone", "food", "crystal"]),
  amount: z.number().int().positive(),
});

const specializationTypes = Object.keys(SPECIALIZATION_DEFS) as [SpecializationType, ...SpecializationType[]];
export const developSpecializationSchema = z.object({ specialization: z.enum(specializationTypes) });
export const autoHaulSchema = z.object({ enabled: z.boolean() });
export const garrisonSchema = z.object({
  mode: z.enum(["station", "recall"]),
  infantry: z.number().int().min(0).default(0),
  cavalry: z.number().int().min(0).default(0),
  siege: z.number().int().min(0).default(0),
}).refine((value) => value.infantry + value.cavalry + value.siege > 0, { message: "Choose at least one unit" });

const terrainCombatModifiers: Record<string, { attacker: number; defender: number }> = {
  plain: { attacker: 1, defender: 1 },
  ridge: { attacker: 0.95, defender: 1.18 },
  forest: { attacker: 0.9, defender: 1.2 },
  cavern: { attacker: 0.85, defender: 1.25 },
  ruins: { attacker: 0.96, defender: 1.12 },
  mine: { attacker: 0.92, defender: 1.15 },
};

export async function listRegions(userId: string) {
  const [regions, ownerships] = await Promise.all([
    prisma.region.findMany({
      include: { ownership: { include: { user: { select: { id: true, nickname: true } } } } },
      orderBy: [{ y: "asc" }, { x: "asc" }],
    }),
    prisma.regionOwnership.findMany({ where: { userId }, include: { region: { select: { x: true, y: true } } }, orderBy: { claimedAt: "asc" } }),
  ]);
  const supplied = suppliedRegionIds(ownerships);
  return regions.map((region) => ({
    ...region,
    isMine: region.ownership?.userId === userId,
    isSupplied: region.ownership?.userId === userId && supplied.has(region.id),
  }));
}

export async function listFrontierScenarios(userId: string) {
  const regions = await prisma.regionOwnership.findMany({
    where: { userId: { not: userId } },
    include: { region: true, user: { select: { id: true, nickname: true } } },
    orderBy: { claimedAt: "asc" },
  });
  return regions.map((ownership) => ({
    regionId: ownership.regionId,
    title: ownership.user.id === "merchant-user" ? "Quartermaster's Exchange" : "Frontier Warden Stronghold",
    owner: ownership.user.nickname,
    objective: ownership.user.id === "merchant-user" ? "Trade with the Quartermaster or seize the lucrative route." : "Break the Warden's defense to secure a contested frontier sector.",
    reward: ownership.user.id === "merchant-user" ? "Market access and premium crystal routes" : `Capture bonus: +${Math.round((ownership.region.baseProductionModifier - 1) * 100)}% ${ownership.region.mainResource} production`,
    contracts: contractsForOwner(ownership.user.id),
  }));
}

export async function claimRegion(userId: string, regionId: string) {
  await settleUserResources(userId);
  const [region, ownerships, resources, activeClaim] = await Promise.all([
    prisma.region.findUnique({ where: { id: regionId }, include: { ownership: true } }),
    prisma.regionOwnership.findMany({ where: { userId }, include: { region: true }, orderBy: { claimedAt: "asc" } }),
    prisma.userResource.findUnique({ where: { userId } }),
    prisma.gameCommand.findFirst({ where: { type: COMMAND_TYPES.CLAIM_EMPTY_REGION, status: "RUNNING", payloadJson: { path: ["regionId"], equals: regionId } } }),
  ]);
  if (!region) throw new Error("Region not found");
  if (region.ownership) throw new Error("Region is already owned");
  if (activeClaim) throw new Error("Another commander is already claiming this sector");
  const isFirstSector = ownerships.length === 0;
  const supplied = suppliedRegionIds(ownerships);
  const origin = ownerships.find((ownership) => supplied.has(ownership.regionId) && areAdjacent(ownership.region, region));
  if (!isFirstSector && !origin) throw new Error("Claims must border a supplied sector");
  if (!isFirstSector && (!resources || Object.entries(CLAIM_COST).some(([resource, amount]) => resources[resource as keyof ResourceBag] < (amount ?? 0)))) {
    throw new Error("Claim requires 20 gold, 50 iron, and 35 food in command reserves");
  }

  return prisma.$transaction(async (tx) => {
    if (!isFirstSector) await tx.userResource.update({
      where: { userId },
      data: { gold: { decrement: CLAIM_COST.gold }, iron: { decrement: CLAIM_COST.iron }, food: { decrement: CLAIM_COST.food } },
    });
    return tx.gameCommand.create({
      data: {
        userId,
        type: COMMAND_TYPES.CLAIM_EMPTY_REGION,
        payloadJson: { regionId, originRegionId: origin?.regionId, cost: isFirstSector ? {} : CLAIM_COST, establishesCommandSector: isFirstSector },
        finishesAt: new Date(Date.now() + 30_000),
      },
    });
  });
}

export async function upgradeRegionDefense(userId: string, regionId: string) {
  await settleUserResources(userId);
  return prisma.$transaction(async (tx) => {
    const ownership = await tx.regionOwnership.findFirst({ where: { userId, regionId }, include: { region: { include: { storage: true } } } });
    if (!ownership) throw new Error("Defense can only be upgraded in one of your sectors");
    const storage = ownership.region.storage ?? await tx.regionStorage.create({ data: { regionId } });
    const nextLevel = ownership.defenseLevel + 1;
    const stoneCost = 80 * nextLevel;
    const ironCost = 50 * nextLevel;
    if (storage.stone < stoneCost || storage.iron < ironCost) throw new Error("Store more stone and iron in this sector to upgrade defenses");
    await tx.regionStorage.update({ where: { id: storage.id }, data: { stone: { decrement: stoneCost }, iron: { decrement: ironCost } } });
    return tx.gameCommand.create({
      data: { userId, type: "UPGRADE_DEFENSE", payloadJson: { regionId, nextLevel, stoneCost, ironCost }, finishesAt: new Date(Date.now() + 30_000 + nextLevel * 10_000) },
    });
  });
}

export async function developSpecialization(userId: string, regionId: string, specialization: SpecializationType) {
  await settleUserResources(userId);
  const definition = SPECIALIZATION_DEFS[specialization];
  return prisma.$transaction(async (tx) => {
    const ownership = await tx.regionOwnership.findFirst({ where: { userId, regionId }, include: { region: { include: { storage: true } } } });
    if (!ownership) throw new Error("Specialization can only be developed in one of your sectors");
    if (ownership.specialization && ownership.specialization !== specialization) throw new Error("This sector already has a specialization");
    const nextLevel = ownership.specializationLevel + 1;
    const cost = scaleCost(definition.baseCost, nextLevel);
    const storage = ownership.region.storage ?? await tx.regionStorage.create({ data: { regionId } });
    for (const [resource, amount] of Object.entries(cost)) {
      if (storage[resource as keyof typeof cost] < (amount ?? 0)) throw new Error(`Not enough ${resource} in sector storage`);
    }
    await tx.regionStorage.update({
      where: { id: storage.id },
      data: Object.fromEntries(Object.entries(cost).map(([resource, amount]) => [resource, { decrement: amount }])),
    });
    const durationSec = Math.ceil(definition.baseDurationSec * Math.pow(1.25, nextLevel - 1));
    return tx.gameCommand.create({
      data: {
        userId,
        type: COMMAND_TYPES.DEVELOP_SPECIALIZATION,
        payloadJson: { regionId, specialization, nextLevel, cost, durationSec },
        finishesAt: new Date(Date.now() + durationSec * 1000),
      },
    });
  });
}

export async function setAutoHaul(userId: string, regionId: string, enabled: boolean) {
  const logistics = await prisma.userResearch.findUnique({ where: { userId_type: { userId, type: "logistics" } } });
  if (enabled && (logistics?.level ?? 0) < 1) throw new Error("Research Logistics level 1 before activating auto-haul");
  const ownership = await prisma.regionOwnership.findFirst({ where: { userId, regionId } });
  if (!ownership) throw new Error("Auto-haul can only be configured in one of your sectors");
  // Settle with the old policy first, so toggling a route never retroactively
  // moves production that accrued before the player enabled it.
  await settleUserResources(userId);
  return prisma.regionOwnership.update({ where: { regionId }, data: { autoHaulEnabled: enabled } });
}

export async function getScoutReport(userId: string, regionId: string) {
  return prisma.scoutReport.findFirst({ where: { userId, regionId, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } });
}

export async function scoutRegion(userId: string, regionId: string) {
  await settleUserResources(userId);
  return prisma.$transaction(async (tx) => {
    const [region, ownedRegions, stock] = await Promise.all([
      tx.region.findUnique({ where: { id: regionId }, include: { ownership: true } }),
      tx.regionOwnership.findMany({ where: { userId }, include: { region: true } }),
      tx.userResource.findUnique({ where: { userId } }),
    ]);
    if (!region) throw new Error("Region not found");
    if (region.ownership?.userId === userId) throw new Error("Your own sector already has full intelligence");
    if (!stock || stock.gold < 5) throw new Error("Scouting costs 5 gold command reserves");
    if (ownedRegions.length === 0) throw new Error("Claim a sector before scouting the frontier");
    const origin = ownedRegions.map((ownership) => ownership.region).sort((left, right) => hexDistance(left, region) - hexDistance(right, region))[0];
    const distance = hexDistance(origin, region);
    const durationSec = 8 + distance * 5;
    await tx.userResource.update({ where: { userId }, data: { gold: { decrement: 5 } } });
    return tx.gameCommand.create({
      data: { userId, type: COMMAND_TYPES.SCOUT_REGION, payloadJson: { regionId, originRegionId: origin.id, distance, durationSec, cost: { gold: 5 } }, finishesAt: new Date(Date.now() + durationSec * 1_000) },
    });
  });
}

export async function manageGarrison(userId: string, regionId: string, input: z.infer<typeof garrisonSchema>) {
  const units = armyFromPayload(input);
  return prisma.$transaction(async (tx) => {
    const [ownership, army] = await Promise.all([
      tx.regionOwnership.findFirst({ where: { userId, regionId } }),
      tx.userArmy.upsert({ where: { userId }, update: {}, create: { userId } }),
    ]);
    if (!ownership) throw new Error("Garrisons can only be managed in your own sectors");
    const garrison = { infantry: ownership.garrisonInfantry, cavalry: ownership.garrisonCavalry, siege: ownership.garrisonSiege };
    if (input.mode === "station") {
      assertArmyAvailable(toArmyBag(army), units);
      await tx.userArmy.update({ where: { userId }, data: { infantry: { decrement: units.infantry }, cavalry: { decrement: units.cavalry }, siege: { decrement: units.siege } } });
    } else {
      assertArmyAvailable(garrison, units);
      await tx.regionOwnership.update({ where: { regionId }, data: { garrisonInfantry: { decrement: units.infantry }, garrisonCavalry: { decrement: units.cavalry }, garrisonSiege: { decrement: units.siege } } });
    }
    const durationSec = input.mode === "station" ? 20 : 12;
    return tx.gameCommand.create({ data: { userId, type: COMMAND_TYPES.GARRISON_TROOPS, payloadJson: { regionId, mode: input.mode, units, durationSec }, finishesAt: new Date(Date.now() + durationSec * 1_000) } });
  });
}

export async function attackRegion(userId: string, input: z.infer<typeof attackRegionSchema>) {
  const payload = attackRegionSchema.parse(input);
  const deployed = armyFromPayload(payload);

  return prisma.$transaction(async (tx) => {
    const [region, ownedRegions, army] = await Promise.all([
      tx.region.findUnique({ where: { id: payload.regionId }, include: { ownership: true } }),
      tx.regionOwnership.findMany({ where: { userId }, include: { region: true } }),
      tx.userArmy.upsert({ where: { userId }, update: {}, create: { userId } }),
    ]);
    if (!region) throw new Error("Region not found");
    if (region.ownership?.userId === userId) throw new Error("You cannot attack your own region");
    if (ownedRegions.length === 0) throw new Error("Claim a sector before deploying an army");
    assertArmyAvailable(toArmyBag(army), deployed);

    const supplied = suppliedRegionIds(ownedRegions);
    const originOwnership = ownedRegions.find((ownership) => supplied.has(ownership.regionId) && areAdjacent(ownership.region, region));
    if (!originOwnership) throw new Error("Attacks must deploy from a supplied neighboring sector");
    const origin = originOwnership.region;
    const distance = hexDistance(origin, region);
    const travelSeconds = 15 + distance * 10;
    const modifiers = terrainCombatModifiers[region.terrain] ?? terrainCombatModifiers.plain;

    await tx.userArmy.update({
      where: { userId },
      data: {
        infantry: { decrement: deployed.infantry },
        cavalry: { decrement: deployed.cavalry },
        siege: { decrement: deployed.siege },
      },
    });

    return tx.gameCommand.create({
      data: {
        userId,
        type: COMMAND_TYPES.ATTACK_REGION,
        payloadJson: { ...payload, deployed, originRegionId: origin.id, originRegionName: origin.name, distance, travelSeconds, modifiers, attackerMorale: army.morale },
        finishesAt: new Date(Date.now() + travelSeconds * 1000),
      },
    });
  });
}

export async function tradeSend(userId: string, input: z.infer<typeof tradeSendSchema>) {
  const payload = tradeSendSchema.parse(input);
  await settleUserResources(userId);
  if (payload.fromRegionId === payload.toRegionId) throw new Error("Choose two different regions");
  const [fromRegion, toRegion] = await Promise.all([
    prisma.region.findUnique({ where: { id: payload.fromRegionId }, include: { ownership: true, storage: true } }),
    prisma.region.findUnique({ where: { id: payload.toRegionId }, include: { ownership: true } }),
  ]);
  if (!fromRegion || !toRegion) throw new Error("Region not found");
  if (fromRegion.ownership?.userId !== userId) throw new Error("Trade must depart from your region");
  const contract = contractForTrade(toRegion.ownership?.userId, payload.resource);
  if (!contract) throw new Error("This destination has no contract for that resource");
  if (payload.amount < contract.minAmount) throw new Error(`${contract.title} requires at least ${contract.minAmount} ${contract.offeredResource}`);

  const tradeHubBonus = fromRegion.ownership?.specialization === "tradeHub" ? (fromRegion.ownership.specializationLevel ?? 0) * 0.1 : 0;
  const quotedReturn = Math.floor(payload.amount * contract.returnRate * (1 + tradeHubBonus));
  const distance = hexDistance(fromRegion, toRegion);
  return prisma.$transaction(async (tx) => {
    const storage = fromRegion.storage ?? await tx.regionStorage.create({ data: { regionId: fromRegion.id } });
    if (storage[payload.resource] < payload.amount) throw new Error(`Not enough ${payload.resource} in departure sector storage`);
    await tx.regionStorage.update({ where: { id: storage.id }, data: { [payload.resource]: { decrement: payload.amount } } });
    return tx.gameCommand.create({
      data: {
        userId,
        type: COMMAND_TYPES.TRADE_SEND,
        payloadJson: { ...payload, contractId: contract.id, contractTitle: contract.title, rewardResource: contract.rewardResource, quotedReturn, distance },
        finishesAt: new Date(Date.now() + (20 + distance * 8) * 1_000),
      },
    });
  });
}
