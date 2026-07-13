import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { COMMAND_TYPES } from "../domain/balance.js";

type JsonObject = Record<string, unknown>;

function payloadOf(value: Prisma.JsonValue): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : {};
}

function inputJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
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

          const attackPower = Number(payload.infantry ?? 0) * 10 + Number(payload.cavalry ?? 0) * 20 + Number(payload.siege ?? 0) * 50;
          const defensePower = region.defensePower + (region.ownership?.defenseLevel ?? 0) * 20;
          const won = attackPower > defensePower;

          if (won) {
            await tx.regionOwnership.upsert({
              where: { regionId: region.id },
              update: { userId: command.userId, claimedAt: new Date() },
              create: { regionId: region.id, userId: command.userId },
            });
          }

          await tx.battleReport.create({
            data: {
              attackerId: command.userId,
              defenderId: region.ownership?.userId,
              regionId: region.id,
              result: won ? "ATTACKER_WIN" : "DEFENDER_WIN",
              payloadJson: inputJson({ attackPower, defensePower, input: payload }),
            },
          });
        }

        if (command.type === COMMAND_TYPES.TRADE_SEND) {
          const resource = String(payload.resource);
          const amount = Number(payload.amount ?? 0);
          if (!["gold", "iron", "stone", "food", "crystal"].includes(resource) || amount <= 0) {
            throw new Error("Invalid trade payload");
          }
          await tx.userResource.update({
            where: { userId: command.userId },
            data: {
              [resource]: { increment: Math.floor(amount * 1.05) },
            },
          });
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
