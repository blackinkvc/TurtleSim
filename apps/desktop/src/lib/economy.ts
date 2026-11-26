export interface MarketItem {
  key: string;
  label: string;
  basePrice: number;
  price: number;
  owned: number;
}

export interface RecipeItem {
  key: string;
  label: string;
  cost: number;
  count: number;
  ready: boolean;
  inputs: { leafy: number; insect: number; pellet: number };
}

export interface EconomyView {
  cash: number;
  reputation: number;
  day: number;
  sales: number;
  hasPet: boolean;
  stockTotal: number;
  stock: { leafy: number; insect: number; pellet: number };
  freezer: { level: number; capacity: number; nextUpgradeCost: number | null };
  pantry: { key: string; label: string; count: number }[];
  market: MarketItem[];
  recipes: RecipeItem[];
}

export interface Appraisal {
  price: number;
  reputationGain: number;
  sellable: boolean;
  reason: string;
  adoptCost: number;
}

export function formatCoins(value: number): string {
  return value.toLocaleString('zh-CN');
}
