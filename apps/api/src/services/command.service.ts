import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { COMMAND_TYPES, RESOURCE_TYPES, type ResourceBag } from "../domain/balance.js";
import { armyFromPayload, UNIT_TYPES, type ArmyBag, type UnitType } from "./army.service.js";

type JsonObject = Record<string, unknown>;

function payloadOf(value: Prisma.JsonValue): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : {};
}

function inputJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function unitPower(army: ArmyBag) {
  return army.infantry * 10 + army.cavalry * 20 + army.siege * 50;
}

const UNIT_COUNTERS: Record<UnitType, UnitType> = { infantry: "cavalry", cavalry: "siege", siege: "infantry" };

function counterAdjustedPower(army: ArmyBag, opponent: ArmyBag) {
  const rawPower = unitPower(army);
  const opponentTotal = UNIT_TYPES.reduce((total, type) => total + opponent[type], 0);
  const bonuses = UNIT_TYPES.reduce((total, type) => {
    total[type] = opponentTotal ? Math.round((opponent[UNIT_COUNTERS[type]] / opponentTotal) * 40) : 0;
    return total;
  }, {} as Record<UnitType, number>);
  const power = UNIT_TYPES.reduce((total, type) => {
    const unitBase = type === "infantry" ? 10 : type === "cavalry" ? 20 : 50;
    return total + army[type] * unitBase * (1 + bonuses[type] / 100);
  }, 0);
  return { rawPower, power: Math.round(power), bonuses };
}

function calculateCasualties(deployed: ArmyBag, lossRate: number): ArmyBag {
  return UNIT_TYPES.reduce((casualties, type) => {
    casualties[type] = Math.min(deployed[type], Math.ceil(deployed[type] * lossRate));
    return casualties;
  }, { infantry: 0, cavalry: 0, siege: 0 });
}

export async function listCommands(userId: string) {
  return prisma.gameCommand.findMany({
    where: { userId },
    orderBy: [{ status: "asc" }, { finishesAt: "asc" }],
    take: 50,
  });
}

export async function processDueCommands() {
  const due = await prisma.gameCommand.findMany({
    where: { status: "RUNNING", finishesAt: { lte: new Date() } },
    orderBy: { finishesAt: "asc" },
    take: 25,
  });

  for (const command of due) {
    try {
      const payload = payloadOf(command.payloadJson);
      await prisma.$transaction(async (tx) => {
        if (command.type === COMMAND_TYPES.BUILDING_UPGRADE) {
          await tx.userBuilding.update({
            where: { userId_type: { userId: command.userId, type: String(payload.buildingType) } },
            data: { level: Number(payload.nextLevel) },
          });
        }

        if (command.type === COMMAND_TYPES.TRAIN_UNITS) {
          const units = armyFromPayload(payload.units && typeof payload.units === "object" ? payload.units as Record<string, unknown> : payload);
          await tx.userArmy.upsert({
            where: { userId: command.userId },
            update: {
              infantry: { increment: units.infantry },
              cavalry: { increment: units.cavalry },
              siege: { increment: units.siege },
            },
            create: { userId: command.userId, ...units },
          });
        }

        if (command.type === COMMAND_TYPES.RESEARCH) {
          await tx.userResearch.update({
            where: { userId_type: { userId: command.userId, type: String(payload.researchType) } },
            data: { level: Number(payload.nextLevel) },
          });
        }

        if (command.type === COMMAND_TYPES.UPGRADE_DEFENSE) {
          await tx.regionOwnership.update({
            where: { regionId: String(payload.regionId) },
            data: { defenseLevel: Number(payload.nextLevel) },
          });
        }

        if (command.type === COMMAND_TYPES.DEVELOP_SPECIALIZATION) {
          await tx.regionOwnership.update({
            where: { regionId: String(payload.regionId) },
            data: { specialization: String(payload.specialization), specializationLevel: Number(payload.nextLevel) },
          });
        }

        if (command.type === COMMAND_TYPES.UPGRADE_WORKER) {
          await tx.mineWorker.update({
            where: { id: String(payload.workerId) },
            data: { level: Number(payload.nextLevel) },
          });
        }

        if (command.type === COMMAND_TYPES.GARRISON_TROOPS) {
          const units = armyFromPayload(payload.units && typeof payload.units === "object" ? payload.units as Record<string, unknown> : payload);
          const mode = String(payload.mode);
          const ownership = await tx.regionOwnership.findFirst({ where: { regionId: String(payload.regionId), userId: command.userId } });
          if (!ownership) throw new Error("Sector ownership changed before the garrison arrived");
          if (mode === "station") {
            await tx.regionOwnership.update({ where: { regionId: ownership.regionId }, data: { garrisonInfantry: { increment: units.infantry }, garrisonCavalry: { increment: units.cavalry }, garrisonSiege: { increment: units.siege } } });
          } else {
            await tx.userArmy.upsert({ where: { userId: command.userId }, update: { infantry: { increment: units.infantry }, cavalry: { increment: units.cavalry }, siege: { increment: units.siege } }, create: { userId: command.userId, ...units } });
          }
        }

        if (command.type === COMMAND_TYPES.SCOUT_REGION) {
          const region = await tx.region.findUnique({ where: { id: String(payload.regionId) }, include: { ownership: true } });
          if (!region) throw new Error("Region not found");
          const fortressBonus = region.ownership?.specialization === "fortress" ? region.ownership.specializationLevel * 30 : 0;
          const garrisonPower = unitPower({ infantry: region.ownership?.garrisonInfantry ?? 0, cavalry: region.ownership?.garrisonCavalry ?? 0, siege: region.ownership?.garrisonSiege ?? 0 });
          await tx.scoutReport.create({ data: { userId: command.userId, regionId: region.id, defensePower: region.defensePower + (region.ownership?.defenseLevel ?? 0) * 20 + fortressBonus, garrisonPower, terrain: region.terrain, expiresAt: new Date(Date.now() + 60 * 60 * 1_000) } });
        }

        if (command.type === COMMAND_TYPES.CLAIM_EMPTY_REGION) {
          const region = await tx.region.findUnique({ where: { id: String(payload.regionId) }, include: { ownership: true } });
          if (!region || region.ownership) throw new Error("Sector is no longer available to claim");
          await tx.regionOwnership.create({
            data: {
              userId: command.userId,
              regionId: String(payload.regionId),
            },
          });
        }

        if (command.type === COMMAND_TYPES.ATTACK_REGION) {
          const region = await tx.region.findUnique({
            where: { id: String(payload.regionId) },
            include: { ownership: true, storage: true },
          });
          if (!region) throw new Error("Region not found");

          const [deployed, tactics, defenderArmy] = await Promise.all([
            Promise.resolve(armyFromPayload(payload.deployed && typeof payload.deployed === "object" ? payload.deployed as Record<string, unknown> : payload)),
            tx.userResearch.findUnique({ where: { userId_type: { userId: command.userId, type: "tactics" } } }),
            region.ownership?.userId ? tx.userArmy.findUnique({ where: { userId: region.ownership.userId } }) : Promise.resolve(null),
          ]);
          const terrainModifiers: Record<string, { attacker: number; defender: number }> = {
            plain: { attacker: 1, defender: 1 }, ridge: { attacker: 0.95, defender: 1.18 }, forest: { attacker: 0.9, defender: 1.2 },
            cavern: { attacker: 0.85, defender: 1.25 }, ruins: { attacker: 0.96, defender: 1.12 }, mine: { attacker: 0.92, defender: 1.15 },
          };
          const modifiers = terrainModifiers[region.terrain] ?? terrainModifiers.plain;
          const fortressBonus = region.ownership?.specialization === "fortress" ? region.ownership.specializationLevel * 30 : 0;
          const garrison = { infantry: region.ownership?.garrisonInfantry ?? 0, cavalry: region.ownership?.garrisonCavalry ?? 0, siege: region.ownership?.garrisonSiege ?? 0 };
          const attackerComposition = counterAdjustedPower(deployed, garrison);
          const defenderComposition = counterAdjustedPower(garrison, deployed);
          const garrisonPower = unitPower(garrison);
          const baseAttackPower = attackerComposition.power;
          const baseDefensePower = region.defensePower + (region.ownership?.defenseLevel ?? 0) * 20 + fortressBonus + defenderComposition.power;
          const tacticsBonus = 1 + (tactics?.level ?? 0) * 0.05;
          const attackerMorale = Math.max(40, Math.min(100, Number(payload.attackerMorale ?? 100)));
          const defenderMorale = defenderArmy?.morale ?? 100;
          const attackerMoraleMultiplier = 0.6 + attackerMorale * 0.004;
          const defenderMoraleMultiplier = 0.6 + defenderMorale * 0.004;
          const attackPower = Math.round(baseAttackPower * modifiers.attacker * tacticsBonus * attackerMoraleMultiplier);
          const defensePower = Math.round(baseDefensePower * modifiers.defender * defenderMoraleMultiplier);
          const won = attackPower > defensePower;
          const lossRate = won
            ? Math.min(0.45, 0.12 + (defensePower / Math.max(1, attackPower + defensePower)) * 0.25)
            : Math.min(0.9, 0.5 + (defensePower / Math.max(1, attackPower + defensePower)) * 0.25);
          const casualties = calculateCasualties(deployed, lossRate);
          const survivors = UNIT_TYPES.reduce((army, type) => {
            army[type] = deployed[type] - casualties[type];
            return army;
          }, { infantry: 0, cavalry: 0, siege: 0 });
          const defenderLossRate = won
            ? 1
            : Math.min(0.65, 0.12 + (attackPower / Math.max(1, attackPower + defensePower)) * 0.4);
          const defenderCasualties = calculateCasualties(garrison, defenderLossRate);
          const loot = RESOURCE_TYPES.reduce((total, resource) => {
            total[resource] = won && region.storage ? Math.floor(region.storage[resource] * 0.25) : 0;
            return total;
          }, { gold: 0, iron: 0, stone: 0, food: 0, crystal: 0 } as ResourceBag);

          if (won) {
            await tx.regionOwnership.upsert({
              where: { regionId: region.id },
              update: { userId: command.userId, claimedAt: new Date(), specialization: null, specializationLevel: 0, garrisonInfantry: 0, garrisonCavalry: 0, garrisonSiege: 0 },
              create: { regionId: region.id, userId: command.userId },
            });
            if (region.storage && RESOURCE_TYPES.some((resource) => loot[resource] > 0)) {
              await tx.regionStorage.update({
                where: { id: region.storage.id },
                data: Object.fromEntries(RESOURCE_TYPES.filter((resource) => loot[resource] > 0).map((resource) => [resource, { decrement: loot[resource] }])),
              });
              await tx.userResource.update({
                where: { userId: command.userId },
                data: Object.fromEntries(RESOURCE_TYPES.filter((resource) => loot[resource] > 0).map((resource) => [resource, { increment: loot[resource] }])),
              });
            }
          } else if (region.ownership && UNIT_TYPES.some((type) => defenderCasualties[type] > 0)) {
            await tx.regionOwnership.update({
              where: { regionId: region.id },
              data: Object.fromEntries(UNIT_TYPES.filter((type) => defenderCasualties[type] > 0).map((type) => [`garrison${type[0].toUpperCase()}${type.slice(1)}`, { decrement: defenderCasualties[type] }])),
            });
          }

          await tx.userArmy.upsert({
            where: { userId: command.userId },
            update: {
              infantry: { increment: survivors.infantry },
              cavalry: { increment: survivors.cavalry },
              siege: { increment: survivors.siege },
            },
            create: { userId: command.userId, ...survivors },
          });

          await tx.battleReport.create({
            data: {
              attackerId: command.userId,
              defenderId: region.ownership?.userId,
              regionId: region.id,
              result: won ? "ATTACKER_WIN" : "DEFENDER_WIN",
              payloadJson: inputJson({
                attackPower, defensePower, baseAttackPower, baseDefensePower, deployed, casualties, survivors, defenderCasualties, loot,
                distance: Number(payload.distance ?? 0), travelSeconds: Number(payload.travelSeconds ?? 0), terrain: region.terrain, modifiers, tacticsBonus, fortressBonus, garrison, garrisonPower,
                counterEffects: { attacker: attackerComposition.bonuses, defender: defenderComposition.bonuses, attackerRawPower: attackerComposition.rawPower, defenderRawPower: defenderComposition.rawPower },
                morale: { attacker: attackerMorale, defender: defenderMorale, attackerMultiplier: attackerMoraleMultiplier, defenderMultiplier: defenderMoraleMultiplier },
              }),
            },
          });
        }

        if (command.type === COMMAND_TYPES.TRADE_SEND) {
          const resource = String(payload.resource);
          const amount = Number(payload.amount ?? 0);
          const rewardResource = String(payload.rewardResource);
          if (!["gold", "iron", "stone", "food", "crystal"].includes(resource) || !["gold", "iron", "stone", "food", "crystal"].includes(rewardResource) || amount <= 0) {
            throw new Error("Invalid trade payload");
          }
          const originRegionId = String(payload.fromRegionId);
          const storage = await tx.regionStorage.findUnique({ where: { regionId: originRegionId } });
          if (!storage) throw new Error("Origin sector storage not found");
          await tx.regionStorage.update({ where: { id: storage.id }, data: { [rewardResource]: { increment: Number(payload.quotedReturn ?? 0) } } });
        }

        await tx.gameCommand.update({
          where: { id: command.id },
          data: { status: "COMPLETED", completedAt: new Date() },
        });
      });
    } catch (err) {
      await prisma.gameCommand.update({
        where: { id: command.id },
        data: { status: "FAILED", error: err instanceof Error ? err.message : "Unknown worker error" },
      });
    }
  }

  return due.length;
}
