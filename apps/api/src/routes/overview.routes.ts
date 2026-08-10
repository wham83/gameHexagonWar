import { Router } from "express";
import { asyncRoute, getUserId } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { CAMPAIGN_STAGES, claimCampaignReward, getCampaignState, type CampaignStage } from "../services/campaign.service.js";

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
    const [campaign, commands] = await Promise.all([
      getCampaignState(userId),
      prisma.gameCommand.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, take: 4 }),
    ]);

    res.json({
      objectives: campaign,
      feed: commands.map((command) => ({
        title: commandTitles[command.type] ?? command.type,
        detail: command.status === "RUNNING" ? "Order in progress" : command.status === "COMPLETED" ? "Order completed" : "Order failed",
        time: command.updatedAt,
        symbol: command.type === "ATTACK_REGION" ? "⚔" : command.type === "TRADE_SEND" ? "◈" : command.type === "TRAIN_UNITS" ? "B" : "◆",
      })),
    });
  }),
);

overviewRouter.post(
  "/campaign/:stage/claim",
  asyncRoute(async (req, res) => {
    const stage = req.params.stage as CampaignStage;
    if (!CAMPAIGN_STAGES.includes(stage)) throw new Error("Unknown campaign stage");
    res.json(await claimCampaignReward(await getUserId(req), stage));
  }),
);
