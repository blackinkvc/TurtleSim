export type SexKey = 'male' | 'female' | 'unknown';
export type RarityKey = 'common' | 'uncommon' | 'rare' | 'precious' | 'legendary';
export type InspectLevelKey = 'basic' | 'advanced';

/** 由根代码推导、可直接喂给 3D 场景的外观参数。 */
export interface GenomeView {
  pattern: string;
  hue: number;
  saturation: number;
  lightness: number;
  extraScute: boolean;
  albino: boolean;
  sizeFactor: number;
  growthRing: number;
  shellRoundness?: number;
  seamAlignment?: number;
}

export interface HatchQuality {
  total: number;
  pattern: number;
  body: number;
  roundness: number;
  seam: number;
  health: number;
  lineage: number;
  rare: number;
}

export interface HatchRecord {
  id: number | null;
  code: string;
  species: string;
  seed?: string;
  sex: SexKey;
  sexLabel?: string;
  femaleChance?: number;
  sizeFactor?: number;
  quality: number | HatchQuality;
  rarity: RarityKey;
  rarityLabel?: string;
  tempC?: number;
  days?: number;
  humidity?: number;
  note?: string;
  source?: 'hatch' | 'import' | string;
  genome?: GenomeView;
  createdAt?: number;
}

export interface CollectionRow {
  id: number;
  code: string;
  species: string;
  sex: SexKey;
  quality: number;
  rarity: RarityKey;
  source: string;
  tempC: number;
  days: number;
  humidity: number;
  createdAt: number;
}

export interface InspectionReport {
  code: string;
  estimate: number;
  low: number;
  high: number;
  margin: number;
  rarity: RarityKey;
  rarityLabel: string;
  certificate: string;
  level: InspectLevelKey;
  levelLabel: string;
}

export const SEX_LABELS: Record<string, string> = {
  male: '雄',
  female: '雌',
  unknown: '未知',
};

export const RARITY_LABELS: Record<string, string> = {
  common: '普通',
  uncommon: '少见',
  rare: '稀有',
  precious: '珍稀',
  legendary: '极珍',
};

export const PATTERN_LABELS: Record<string, string> = {
  concentric: '同心纹',
  radial: '放射纹',
  marbled: '大理石纹',
  reticulated: '网纹',
};

export function qualityTotal(quality: number | HatchQuality): number {
  return typeof quality === 'number' ? quality : quality.total;
}

export function formatQuality(value: number): string {
  return value.toFixed(1);
}

/** 与 Rust 侧 female_probability 保持一致的 TSD 1a 曲线。 */
export function femaleProbability(tempC: number): number {
  if (tempC <= 27) return 0.08;
  if (tempC >= 31) return 0.92;
  return 0.08 + ((tempC - 27) / 4) * 0.84;
}

/** 与 Rust 侧一致的孵化区间，前端只用于滑杆边界。 */
export const INCUBATION_BOUNDS = {
  temp: { min: 26, max: 33, step: 0.1, ideal: 29 },
  days: { min: 45, max: 90, step: 1, ideal: 60 },
  humidity: { min: 60, max: 90, step: 1, ideal: 80 },
};
