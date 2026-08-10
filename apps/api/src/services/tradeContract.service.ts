import type { ResourceType } from "../domain/balance.js";

export type TradeContract = {
  id: string;
  title: string;
  description: string;
  offeredResource: ResourceType;
  rewardResource: ResourceType;
  minAmount: number;
  returnRate: number;
};

const QUARTERMASTER_CONTRACTS: TradeContract[] = [
  { id: "quartermaster-iron-crystal", title: "Refinery requisition", description: "Deliver iron for research-grade crystal.", offeredResource: "iron", rewardResource: "crystal", minAmount: 40, returnRate: 0.2 },
  { id: "quartermaster-stone-gold", title: "Fortification materials", description: "Deliver stone for command gold.", offeredResource: "stone", rewardResource: "gold", minAmount: 60, returnRate: 1.5 },
];

export function contractsForOwner(ownerId?: string) {
  return ownerId === "merchant-user" ? QUARTERMASTER_CONTRACTS : [];
}

export function contractForTrade(ownerId: string | undefined, offeredResource: ResourceType) {
  return contractsForOwner(ownerId).find((contract) => contract.offeredResource === offeredResource);
}
