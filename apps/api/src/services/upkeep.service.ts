import type { UserArmy } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { EMPTY_ARMY, upkeepPerHour, type ArmyBag } from "./army.service.js";

function upkeepCarry(value: unknown) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return { food: Math.max(0, Number(source.food ?? 0)), gold: Math.max(0, Number(source.gold ?? 0)) };
}

function stationedArmy(rows: { garrisonInfantry: number; garrisonCavalry: number; garrisonSiege: number }[]): ArmyBag {
  return rows.reduce((total, row) => ({
    infantry: total.infantry + row.garrisonInfantry,
    cavalry: total.cavalry + row.garrisonCavalry,
    siege: total.siege + row.garrisonSiege,
  }), { ...EMPTY_ARMY });
}

export async function settleArmyUpkeep(userId: string, now = new Date()) {
  const [army, resource, garrisons] = await Promise.all([
    prisma.userArmy.upsert({ where: { userId }, update: {}, create: { userId } }),
    prisma.userResource.findUnique({ where: { userId } }),
    prisma.regionOwnership.findMany({ where: { userId }, select: { garrisonInfantry: true, garrisonCavalry: true, garrisonSiege: true } }),
  ]);
  if (!resource) throw new Error("User resources not found");
  const elapsedHours = Math.max(0, (now.getTime() - army.lastUpkeepAt.getTime()) / 3_600_000);
  const carry = upkeepCarry(army.upkeepCarry);
  const rates = upkeepPerHour({ infantry: army.infantry, cavalry: army.cavalry, siege: army.siege }, stationedArmy(garrisons));
  const foodAccrued = carry.food + rates.food * elapsedHours;
  const goldAccrued = carry.gold + rates.gold * elapsedHours;
  const due = { food: Math.floor(foodAccrued), gold: Math.floor(goldAccrued) };
  const paid = { food: Math.min(resource.food, due.food), gold: Math.min(resource.gold, due.gold) };
  const coverage = Math.min(due.food ? paid.food / due.food : 1, due.gold ? paid.gold / due.gold : 1);
  const moraleDelta = coverage < 1
    ? -Math.max(1, Math.ceil((1 - coverage) * 10 * elapsedHours))
    : Math.floor(elapsedHours / 2);
  const nextMorale = Math.max(40, Math.min(100, army.morale + moraleDelta));
  const [updatedArmy, updatedResource] = await prisma.$transaction([
    prisma.userArmy.update({
      where: { id: army.id },
      data: { morale: nextMorale, lastUpkeepAt: now, upkeepCarry: { food: foodAccrued - due.food, gold: goldAccrued - due.gold } },
    }),
    prisma.userResource.update({ where: { userId }, data: { food: { decrement: paid.food }, gold: { decrement: paid.gold } } }),
  ]);
  return { army: updatedArmy as UserArmy, resource: updatedResource, rates, due, paid, coverage };
}
