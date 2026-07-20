export const RESOURCE_TYPES = ["gold", "iron", "stone", "food", "crystal"] as const;

export type ResourceType = (typeof RESOURCE_TYPES)[number];
export type ResourceBag = Record<ResourceType, number>;

export const EMPTY_RESOURCES: ResourceBag = {
  gold: 0,
  iron: 0,
  stone: 0,
  food: 0,
  crystal: 0,
};

export const BUILDING_DEFS = {
  mine: {
    label: "Mine",
    baseCost: { stone: 50, iron: 20 },
    baseDurationSec: 60,
    productionBonusPerLevel: 0.15,
  },
  warehouse: {
    label: "Warehouse",
    baseCost: { stone: 40, iron: 10 },
    baseDurationSec: 45,
    capacityBonusPerLevel: 1000,
  },
  barracks: {
    label: "Barracks",
    baseCost: { stone: 80, iron: 60, food: 40 },
    baseDurationSec: 120,
  },
  tradingPost: {
    label: "Trading Post",
    baseCost: { stone: 60, gold: 30 },
    baseDurationSec: 90,
  },
} as const;

export type BuildingType = keyof typeof BUILDING_DEFS;

export const BASE_PRODUCTION_PER_HOUR: ResourceBag = {
  gold: 20,
  iron: 60,
  stone: 80,
  food: 100,
  crystal: 5,
};

export const COMMAND_TYPES = {
  BUILDING_UPGRADE: "BUILDING_UPGRADE",
  CLAIM_EMPTY_REGION: "CLAIM_EMPTY_REGION",
  ATTACK_REGION: "ATTACK_REGION",
  TRADE_SEND: "TRADE_SEND",
  TRAIN_UNITS: "TRAIN_UNITS",
  RESEARCH: "RESEARCH",
  UPGRADE_DEFENSE: "UPGRADE_DEFENSE",
  DEVELOP_SPECIALIZATION: "DEVELOP_SPECIALIZATION",
  UPGRADE_WORKER: "UPGRADE_WORKER",
  GARRISON_TROOPS: "GARRISON_TROOPS",
  SCOUT_REGION: "SCOUT_REGION",
} as const;

export const RESEARCH_DEFS = {
  metallurgy: { label: "Metallurgy", description: "+5% production in every owned sector", baseCost: { gold: 40, iron: 80, crystal: 6 }, durationSec: 45 },
  logistics: { label: "Logistics", description: "+400 cargo capacity in every owned sector", baseCost: { gold: 50, stone: 70, crystal: 8 }, durationSec: 50 },
  tactics: { label: "Tactics", description: "+5% attack power per level", baseCost: { gold: 70, iron: 90, food: 60, crystal: 10 }, durationSec: 60 },
} as const;

export type ResearchType = keyof typeof RESEARCH_DEFS;

export const SPECIALIZATION_DEFS = {
  extractor: { label: "Extractor Complex", description: "Amplifies this sector's native resource production by 50% per level.", baseCost: { stone: 120, iron: 80, food: 60 }, baseDurationSec: 60 },
  foundry: { label: "Military Foundry", description: "Reduces troop training time by 10% per level.", baseCost: { iron: 150, stone: 100, food: 80 }, baseDurationSec: 75 },
  tradeHub: { label: "Trade Hub", description: "Improves caravan return value by 10% per level.", baseCost: { gold: 100, stone: 90, food: 70 }, baseDurationSec: 70 },
  fortress: { label: "Frontier Fortress", description: "Adds 30 defense power per level to this sector.", baseCost: { stone: 180, iron: 120, food: 90 }, baseDurationSec: 90 },
} as const;

export type SpecializationType = keyof typeof SPECIALIZATION_DEFS;

export function scaleCost(cost: Partial<ResourceBag>, nextLevel: number): Partial<ResourceBag> {
  return Object.fromEntries(
    Object.entries(cost).map(([resource, amount]) => [
      resource,
      Math.ceil((amount ?? 0) * Math.pow(1.65, Math.max(0, nextLevel - 1))),
    ]),
  ) as Partial<ResourceBag>;
}

export function hasResources(current: ResourceBag, cost: Partial<ResourceBag>) {
  return Object.entries(cost).every(([resource, amount]) => current[resource as ResourceType] >= (amount ?? 0));
}

export function subtractResources(current: ResourceBag, cost: Partial<ResourceBag>): ResourceBag {
  const next = { ...current };
  for (const [resource, amount] of Object.entries(cost)) {
    next[resource as ResourceType] -= amount ?? 0;
  }
  return next;
}
