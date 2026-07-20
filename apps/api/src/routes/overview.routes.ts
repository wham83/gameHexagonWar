import { Router } from "express";
import { asyncRoute, getUserId } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";

const commandTitles: Record<string, string> = {
  BUILDING_UPGRADE: "Infrastructure upgrade",
  CLAIM_EMPTY_REGION: "Territory claim",
  ATTACK_REGION: "Combat deployment",
  TRADE_SEND: "Trade caravan",
  TRAIN_UNITS: "Unit training",
};

export const overviewRouter = Router();

overviewRouter.get(
  "/",
  asyncRoute(async (req, res) => {
    const userId = await getUserId(req);
    const [mine, ownedRegions, victories, commands] = await Promise.all([
      prisma.userBuilding.findUnique({ where: { userId_type: { userId, type: "mine" } } }),
      prisma.regionOwnership.count({ where: { userId } }),
      prisma.battleReport.count({ where: { attackerId: userId, result: "ATTACKER_WIN" } }),
      prisma.gameCommand.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, take: 4 }),
    ]);

    res.json({
      objectives: [
        { label: "Upgrade Mine to Lv. 3", progress: `${Math.min(mine?.level ?? 1, 3)} / 3`, tone: "teal" },
        { label: "Claim three sectors", progress: `${Math.min(ownedRegions, 3)} / 3`, tone: "gold" },
        { label: "Win first skirmish", progress: `${Math.min(victories, 1)} / 1`, tone: "violet" },
      ],
      feed: commands.map((command) => ({
        title: commandTitles[command.type] ?? command.type,
        detail: command.status === "RUNNING" ? "Order in progress" : command.status === "COMPLETED" ? "Order completed" : "Order failed",
        time: command.updatedAt,
        symbol: command.type === "ATTACK_REGION" ? "⚔" : command.type === "TRADE_SEND" ? "◈" : command.type === "TRAIN_UNITS" ? "B" : "◆",
      })),
    });
  }),
);
