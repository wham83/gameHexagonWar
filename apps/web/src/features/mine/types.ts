export type MineWorker = {
  id: string;
  name: string;
  level: number;
  grade: string;
  miningPower: number;
  assignedResource: string;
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
};
