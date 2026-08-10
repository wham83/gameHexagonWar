import { prisma } from "../lib/prisma.js";
import { HttpError } from "../lib/http.js";
import { getSuppliedRegionIds } from "./supply.service.js";

export const CAMPAIGN_STAGES = ["secure-route", "supply-network", "quartermaster-trade", "warden-scout", "warden-capture"] as const;
export type CampaignStage = (typeof CAMPAIGN_STAGES)[number];

type CampaignDefinition = {
  stage: CampaignStage;
  label: string;
  tone: "teal" | "gold" | "violet";
  rewardLabel: string;
  reward: { resources?: Record<string, number>; army?: Record<string, number> };
};

const CAMPAIGN: CampaignDefinition[] = [
  { stage: "secure-route", label: "Secure a frontier route", tone: "teal", rewardLabel: "80 iron · 100 food", reward: { resources: { iron: 80, food: 100 } } },
  { stage: "supply-network", label: "Establish supply to three sectors", tone: "gold", rewardLabel: "80 gold · 120 stone", reward: { resources: { gold: 80, stone: 120 } } },
  { stage: "quartermaster-trade", label: "Trade with the Quartermaster", tone: "violet", rewardLabel: "100 gold · 20 crystal", reward: { resources: { gold: 100, crystal: 20 } } },
  { stage: "warden-scout", label: "Scout the Warden stronghold", tone: "teal", rewardLabel: "8 cavalry reinforcements", reward: { army: { cavalry: 8 } } },
  { stage: "warden-capture", label: "Capture the Warden stronghold", tone: "gold", rewardLabel: "400 gold · 50 crystal", reward: { resources: { gold: 400, crystal: 50 } } },
];

export async function getCampaignState(userId: string) {
  const [ownedRegions, supplied, quartermasterTrades, wardenRegion, claims] = await Promise.all([
    prisma.regionOwnership.count({ where: { userId } }),
    getSuppliedRegionIds(userId),
    prisma.marketTrade.count({ where: { buyerId: userId, order: { sellerId: "merchant-user" } } }),
    prisma.region.findUnique({ where: { x_y: { x: 6, y: 6 } }, select: { id: true, ownership: { select: { userId: true } } } }),
    prisma.campaignReward.findMany({ where: { userId }, select: { stage: true } }),
  ]);
  const wardenScout = wardenRegion ? await prisma.scoutReport.count({ where: { userId, regionId: wardenRegion.id } }) : 0;
  const progressByStage: Record<CampaignStage, { current: number; target: number; suffix: string }> = {
    "secure-route": { current: ownedRegions, target: 2, suffix: "sectors" },
    "supply-network": { current: supplied.size, target: 3, suffix: "supplied" },
    "quartermaster-trade": { current: quartermasterTrades, target: 1, suffix: "trades" },
    "warden-scout": { current: wardenScout, target: 1, suffix: "reports" },
    "warden-capture": { current: wardenRegion?.ownership?.userId === userId ? 1 : 0, target: 1, suffix: "captured" },
  };
  const claimed = new Set(claims.map((claim) => claim.stage));
  return CAMPAIGN.map((definition, index) => {
    const progress = progressByStage[definition.stage];
    return {
      ...definition,
      progress: `${Math.min(progress.current, progress.target)} / ${progress.target} ${progress.suffix}`,
      complete: progress.current >= progress.target,
      claimed: claimed.has(definition.stage),
      unlocked: index === 0 || claimed.has(CAMPAIGN[index - 1].stage),
    };
  });
}

export async function claimCampaignReward(userId: string, stage: CampaignStage) {
  const campaign = await getCampaignState(userId);
  const current = campaign.find((entry) => entry.stage === stage);
  if (!current) throw new HttpError(404, "Campaign stage not found");
  if (!current.unlocked) throw new HttpError(400, "Claim the previous campaign reward first");
  if (!current.complete) throw new HttpError(400, "Complete this campaign objective before claiming its reward");
  if (current.claimed) throw new HttpError(409, "Campaign reward already claimed");

  return prisma.$transaction(async (tx) => {
    await tx.campaignReward.create({ data: { userId, stage } });
    if (current.reward.resources) {
      await tx.userResource.update({
        where: { userId },
        data: Object.fromEntries(Object.entries(current.reward.resources).map(([resource, amount]) => [resource, { increment: amount }])),
      });
    }
    if (current.reward.army) {
      await tx.userArmy.upsert({
        where: { userId },
        update: Object.fromEntries(Object.entries(current.reward.army).map(([unit, amount]) => [unit, { increment: amount }])),
        create: { userId, infantry: current.reward.army.infantry ?? 0, cavalry: current.reward.army.cavalry ?? 0, siege: current.reward.army.siege ?? 0 },
      });
    }
    return current;
  });
}
