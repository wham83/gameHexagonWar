export type Region = {
  id: string;
  name: string;
  x: number;
  y: number;
  terrain: string;
  mainResource: string;
  baseProductionModifier: number;
  defensePower: number;
  tradeModifier: number;
  isMine?: boolean;
  isSupplied?: boolean;
  ownership?: {
    userId: string;
    defenseLevel: number;
    specialization?: string | null;
    specializationLevel?: number;
    autoHaulEnabled?: boolean;
    garrisonInfantry?: number;
    garrisonCavalry?: number;
    garrisonSiege?: number;
    user?: { nickname: string };
  } | null;
};
