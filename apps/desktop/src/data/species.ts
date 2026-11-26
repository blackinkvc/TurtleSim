import astrochelys from '../../../../packages/data/species/astrochelys_radiata.json';
import centrochelys from '../../../../packages/data/species/centrochelys_sulcata.json';
import chelydra from '../../../../packages/data/species/chelydra_serpentina.json';
import cuora from '../../../../packages/data/species/cuora_flavomarginata.json';
import cuoraTri from '../../../../packages/data/species/cuora_trifasciata.json';
import graptemys from '../../../../packages/data/species/graptemys_geographica.json';
import mauremys from '../../../../packages/data/species/mauremys_reevesii.json';
import sternotherus from '../../../../packages/data/species/sternotherus_odoratus.json';
import testudo from '../../../../packages/data/species/testudo_hermanni.json';
import trachemys from '../../../../packages/data/species/trachemys_scripta.json';
import expanded from '../../../../packages/data/species/expanded.json';

export interface Species {
  code: string;
  names: { zh: string; en: string; latin: string };
  era: string;
  region: string[];
  habitat: string[];
  adultSizeCm: number[];
  lifespanYears: number[];
  dietType: string;
  careDifficulty: number;
  iucn: string;
  tradePolicy: string;
  isExtinct: boolean;
  baseValue: number;
  envProfile: {
    tempHot: number[];
    tempCool: number[];
    humidity: number[];
    uvbIndex: number[];
  };
  morphBounds: {
    shellPattern: string[];
    albinism: number;
    extraScute: number;
  };
  model: { rig: string; glb: string; scale: number };
  sources?: string[];
}

export const SPECIES: Species[] = [
  mauremys,
  cuora,
  cuoraTri,
  trachemys,
  chelydra,
  graptemys,
  sternotherus,
  testudo,
  centrochelys,
  astrochelys,
  ...(expanded as Species[]),
];

const DEFAULT_SOURCES: Record<string, string[]> = {
  prehistoric: ['PBDB 古生物数据库', 'Fossilworks 化石库', '《中国古脊椎动物志》'],
  historic: ['IUCN 红色名录 2024-2', 'TFTSG 龟类名录', 'CITES 附录'],
  modern: ['IUCN 红色名录 2024-2', 'TFTSG 龟类名录', 'CITES 附录'],
};

/** 科普卡的资料来源：物种自带优先，否则按时代给出可查询的权威数据库。 */
export function speciesSources(species: Species): string[] {
  return species.sources ?? DEFAULT_SOURCES[species.era] ?? DEFAULT_SOURCES.modern;
}

export function findSpecies(code: string): Species {
  return SPECIES.find((item) => item.code === code) ?? SPECIES[0];
}

/** 引进幼体的价格，与 Rust 内核的 adopt_cost 保持一致（15%，下限 120）。 */
export function adoptPrice(species: Species): number {
  return Math.max(120, Math.floor((species.baseValue * 15) / 100));
}
