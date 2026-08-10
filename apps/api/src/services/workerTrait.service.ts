import type { ResourceType } from "../domain/balance.js";

export const WORKER_TRAITS = {
  iron_specialist: { label: "Iron Specialist", description: "+25% effective power while mining iron.", resource: "iron", bonus: 0.25 },
  stone_mason: { label: "Stone Mason", description: "+25% effective power while mining stone.", resource: "stone", bonus: 0.25 },
  food_forager: { label: "Food Forager", description: "+25% effective power while mining food.", resource: "food", bonus: 0.25 },
  gold_prospector: { label: "Gold Prospector", description: "+25% effective power while mining gold.", resource: "gold", bonus: 0.25 },
  crystal_scout: { label: "Crystal Scout", description: "+35% effective power while mining crystal.", resource: "crystal", bonus: 0.35 },
  veteran: { label: "Veteran", description: "+12% effective power on every assignment.", resource: null, bonus: 0.12 },
} as const;

export type WorkerTrait = keyof typeof WORKER_TRAITS;

export function traitPower(worker: { miningPower: number; level: number; trait?: string | null }, resource: ResourceType) {
  const trait = worker.trait && worker.trait in WORKER_TRAITS ? WORKER_TRAITS[worker.trait as WorkerTrait] : undefined;
  const multiplier = trait && (trait.resource === null || trait.resource === resource) ? 1 + trait.bonus : 1;
  return worker.miningPower * worker.level * multiplier;
}
