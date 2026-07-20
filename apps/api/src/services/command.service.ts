import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { COMMAND_TYPES } from "../domain/balance.js";
import { armyFromPayload, UNIT_TYPES, type ArmyBag } from "./army.service.js";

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
            include: { ownership: true },
          });
          if (!region) throw new Error("Region not found");

          const [deployed, tactics] = await Promise.all([
            Promise.resolve(armyFromPayload(payload.deployed && typeof payload.deployed === "object" ? payload.deployed as Record<string, unknown> : payload)),
            tx.userResearch.findUnique({ where: { userId_type: { userId: command.userId, type: "tactics" } } }),
          ]);
          const terrainModifiers: Record<string, { attacker: number; defender: number }> = {
            plain: { attacker: 1, defender: 1 }, ridge: { attacker: 0.95, defender: 1.18 }, forest: { attacker: 0.9, defender: 1.2 },
            cavern: { attacker: 0.85, defender: 1.25 }, ruins: { attacker: 0.96, defender: 1.12 }, mine: { attacker: 0.92, defender: 1.15 },
          };
          const modifiers = terrainModifiers[region.terrain] ?? terrainModifiers.plain;
          const baseAttackPower = unitPower(deployed);
          const fortressBonus = region.ownership?.specialization === "fortress" ? region.ownership.specializationLevel * 30 : 0;
          const garrison = { infantry: region.ownership?.garrisonInfantry ?? 0, cavalry: region.ownership?.garrisonCavalry ?? 0, siege: region.ownership?.garrisonSiege ?? 0 };
          const garrisonPower = unitPower(garrison);
          const baseDefensePower = region.defensePower + (region.ownership?.defenseLevel ?? 0) * 20 + fortressBonus + garrisonPower;
          const tacticsBonus = 1 + (tactics?.level ?? 0) * 0.05;
          const attackPower = Math.round(baseAttackPower * modifiers.attacker * tacticsBonus);
          const defensePower = Math.round(baseDefensePower * modifiers.defender);
          const won = attackPower > defensePower;
          const lossRate = won
            ? Math.min(0.45, 0.12 + (defensePower / Math.max(1, attackPower + defensePower)) * 0.25)
            : Math.min(0.9, 0.5 + (defensePower / Math.max(1, attackPower + defensePower)) * 0.25);
          const casualties = calculateCasualties(deployed, lossRate);
          const survivors = UNIT_TYPES.reduce((army, type) => {
            army[type] = deployed[type] - casualties[type];
            return army;
          }, { infantry: 0, cavalry: 0, siege: 0 });

          if (won) {
            await tx.regionOwnership.upsert({
              where: { regionId: region.id },
              update: { userId: command.userId, claimedAt: new Date(), specialization: null, specializationLevel: 0, garrisonInfantry: 0, garrisonCavalry: 0, garrisonSiege: 0 },
              create: { regionId: region.id, userId: command.userId },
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
                attackPower, defensePower, baseAttackPower, baseDefensePower, deployed, casualties, survivors,
                distance: Number(payload.distance ?? 0), travelSeconds: Number(payload.travelSeconds ?? 0), terrain: region.terrain, modifiers, tacticsBonus, fortressBonus, garrison, garrisonPower,
              }),
            },
          });
        }

        if (command.type === COMMAND_TYPES.TRADE_SEND) {
          const resource = String(payload.resource);
          const amount = Number(payload.amount ?? 0);
          if (!["gold", "iron", "stone", "food", "crystal"].includes(resource) || amount <= 0) {
            throw new Error("Invalid trade payload");
          }
          const originRegionId = String(payload.fromRegionId);
          const storage = await tx.regionStorage.findUnique({ where: { regionId: originRegionId } });
          if (!storage) throw new Error("Origin sector storage not found");
          await tx.regionStorage.update({ where: { id: storage.id }, data: { [resource]: { increment: Number(payload.quotedReturn ?? amount) } } });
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
