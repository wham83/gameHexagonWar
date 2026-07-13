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
  ownership?: {
    userId: string;
    defenseLevel: number;
    user?: { nickname: string };
  } | null;
};
