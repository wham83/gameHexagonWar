export type MineWorker = {
  id: string;
  name: string;
  level: number;
  grade: string;
  miningPower: number;
  assignedResource: string;
  trait?: string | null;
  traitDetails?: { id: string; label: string; description: string };
  nextUpgradeCost?: Record<string, number>;
  upgradeDurationSec?: number;
};

export type MineNode = {
  id: string;
  resource: string;
  x: number;
  y: number;
};

export type MineState = {
  workers: MineWorker[];
  nodes: MineNode[];
  productionPerHour?: Record<string, number>;
  recruitment?: {
    slots: number;
    workers: number;
    availableSlots: number;
    offers: {
      id: string;
      name: string;
      grade: string;
      miningPower: number;
      assignedResource: string;
      goldCost: number;
      foodCost: number;
      crystalCost: number;
      expiresAt: string;
      traitDetails?: { id: string; label: string; description: string };
    }[];
  };
};
