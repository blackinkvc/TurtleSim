import cuora from '../../../../packages/data/species/cuora_flavomarginata.json';
import mauremys from '../../../../packages/data/species/mauremys_reevesii.json';
import trachemys from '../../../../packages/data/species/trachemys_scripta.json';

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
}

export const SPECIES: Species[] = [mauremys, cuora, trachemys];
