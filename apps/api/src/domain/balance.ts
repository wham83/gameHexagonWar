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
} as const;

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
