import type { UserArmy } from "@prisma/client";
import { z } from "zod";
import { COMMAND_TYPES, type ResourceBag } from "../domain/balance.js";
import { prisma } from "../lib/prisma.js";
import { settleUserResources } from "./production.service.js";

export const UNIT_TYPES = ["infantry", "cavalry", "siege"] as const;
export type UnitType = (typeof UNIT_TYPES)[number];
export type ArmyBag = Record<UnitType, number>;

export const EMPTY_ARMY: ArmyBag = { infantry: 0, cavalry: 0, siege: 0 };
export const UNIT_TRAINING_COSTS: Record<UnitType, Partial<ResourceBag>> = {
  infantry: { iron: 8, food: 6 },
  cavalry: { gold: 3, iron: 18, food: 15 },
  siege: { iron: 45, stone: 30, food: 20 },
};

export const UNIT_UPKEEP_PER_HOUR: Record<UnitType, { food: number; gold: number }> = {
  infantry: { food: 0.45, gold: 0.08 },
  cavalry: { food: 0.9, gold: 0.16 },
  siege: { food: 1.8, gold: 0.4 },
};

export function upkeepPerHour(fieldArmy: ArmyBag, garrison: ArmyBag = EMPTY_ARMY) {
  return UNIT_TYPES.reduce((total, type) => {
    const count = fieldArmy[type] + garrison[type];
    total.food += count * UNIT_UPKEEP_PER_HOUR[type].food;
    total.gold += count * UNIT_UPKEEP_PER_HOUR[type].gold;
    return total;
  }, { food: 0, gold: 0 });
}

export function trainingQuote(units: ArmyBag, barracksLevel: number, foundryLevel = 0) {
  const cost: ResourceBag = { gold: 0, iron: 0, stone: 0, food: 0, crystal: 0 };
  const workload = units.infantry + units.cavalry * 2 + units.siege * 4;
  for (const type of UNIT_TYPES) {
    for (const [resource, amount] of Object.entries(UNIT_TRAINING_COSTS[type])) {
      cost[resource as keyof ResourceBag] += (amount ?? 0) * units[type];
    }
  }
  const speedMultiplier = Math.max(0.45, 1 - (barracksLevel - 1) * 0.08 - foundryLevel * 0.1);
  return { cost, workload, durationSec: Math.max(12, Math.ceil((12 + workload * 3) * speedMultiplier)), perOrderLimit: barracksLevel * 20 };
}

export const trainArmySchema = z.object({
  infantry: z.number().int().min(0).default(0),
  cavalry: z.number().int().min(0).default(0),
  siege: z.number().int().min(0).default(0),
}).refine((value) => value.infantry + value.cavalry + value.siege > 0, { message: "Train at least one unit" });

export function toArmyBag(army: Pick<UserArmy, UnitType>): ArmyBag {
  return {
    infantry: army.infantry,
    cavalry: army.cavalry,
    siege: army.siege,
  };
}

export function armyFromPayload(payload: Record<string, unknown>): ArmyBag {
  return UNIT_TYPES.reduce((army, type) => {
    army[type] = Math.max(0, Math.floor(Number(payload[type] ?? 0)));
    return army;
  }, { ...EMPTY_ARMY });
}

export function assertArmyAvailable(available: ArmyBag, requested: ArmyBag) {
  for (const type of UNIT_TYPES) {
    if (requested[type] > available[type]) throw new Error(`Not enough ${type}`);
  }
}

export async function getArmy(userId: string) {
  const [army, garrisons] = await Promise.all([
    prisma.userArmy.upsert({
    where: { userId },
    update: {},
    create: { userId },
    }),
    prisma.regionOwnership.findMany({ where: { userId }, select: { garrisonInfantry: true, garrisonCavalry: true, garrisonSiege: true } }),
  ]);
  const stationed = garrisons.reduce((total, garrison) => ({
    infantry: total.infantry + garrison.garrisonInfantry,
    cavalry: total.cavalry + garrison.garrisonCavalry,
    siege: total.siege + garrison.garrisonSiege,
  }), { ...EMPTY_ARMY });
  return { ...toArmyBag(army), morale: army.morale, upkeepPerHour: upkeepPerHour(toArmyBag(army), stationed) };
}

export async function getTrainingInfo(userId: string) {
  const [barracks, foundries] = await Promise.all([
    prisma.userBuilding.findUnique({ where: { userId_type: { userId, type: "barracks" } } }),
    prisma.regionOwnership.aggregate({ where: { userId, specialization: "foundry" }, _sum: { specializationLevel: true } }),
  ]);
  const barracksLevel = barracks?.level ?? 1;
  const foundryLevel = foundries._sum.specializationLevel ?? 0;
  return { barracksLevel, foundryLevel, unitCosts: UNIT_TRAINING_COSTS, perOrderLimit: barracksLevel * 20 };
}

export async function trainArmy(userId: string, input: z.infer<typeof trainArmySchema>) {
  const units = trainArmySchema.parse(input);
  const totalUnits = units.infantry + units.cavalry + units.siege;
  await settleUserResources(userId);

  return prisma.$transaction(async (tx) => {
    const [barracks, stock, foundries] = await Promise.all([
      tx.userBuilding.findUnique({ where: { userId_type: { userId, type: "barracks" } } }),
      tx.userResource.findUnique({ where: { userId } }),
      tx.regionOwnership.aggregate({ where: { userId, specialization: "foundry" }, _sum: { specializationLevel: true } }),
    ]);
    if (!stock) throw new Error("User resources not found");
    const barracksLevel = barracks?.level ?? 1;
    const quote = trainingQuote(units, barracksLevel, foundries._sum.specializationLevel ?? 0);
    if (totalUnits > quote.perOrderLimit) throw new Error(`Barracks level ${barracksLevel} can train up to ${quote.perOrderLimit} units per order`);
    const { cost } = quote;
    for (const [resource, amount] of Object.entries(cost)) {
      if (stock[resource as keyof ResourceBag] < amount) throw new Error(`Not enough ${resource}`);
    }

    await tx.userResource.update({
      where: { userId },
      data: {
        gold: { decrement: cost.gold }, iron: { decrement: cost.iron }, stone: { decrement: cost.stone }, food: { decrement: cost.food }, crystal: { decrement: cost.crystal },
      },
    });
    return tx.gameCommand.create({
      data: {
        userId,
        type: COMMAND_TYPES.TRAIN_UNITS,
        payloadJson: { units, cost, durationSec: quote.durationSec, workload: quote.workload },
        finishesAt: new Date(Date.now() + quote.durationSec * 1000),
      },
    });
  });
}
