import type { Palette } from './speciesAppearance';

export type StyleEyes = 'cute' | 'dot' | 'glow' | 'slit';
export type StyleShell = 'species' | 'voxel' | 'faceted' | 'mech';

export interface ModelStyle {
  id: string;
  no: string;
  name: string;
  note: string;
  /** 覆盖物种配色；不填则沿用该物种自身颜色 */
  palette?: Partial<Palette>;
  headScale: number;
  eyeScale: number;
  legScale: number;
  eyes: StyleEyes;
  shell: StyleShell;
  metalness: number;
  /** 大于 0 时统一覆盖所有材质的粗糙度 */
  roughness: number;
  flat: boolean;
  outline: boolean;
  inkMark: boolean;
  emissive: string | null;
}

function style(
  no: string,
  id: string,
  name: string,
  note: string,
  patch: Partial<ModelStyle>,
): ModelStyle {
  return {
    id,
    no,
    name,
    note,
    headScale: 1,
    eyeScale: 1,
    legScale: 1,
    eyes: 'cute',
    shell: 'species',
    metalness: 0,
    roughness: 0,
    flat: false,
    outline: false,
    inkMark: false,
    emissive: null,
    ...patch,
  };
}

/** 图鉴选型页里通过的 10 套建模，玩家可在生态箱里随时切换。 */
export const MODEL_STYLES: ModelStyle[] = [
  style('01', 'classic', '经典卡通', '圆甲亮缘、大眼高光，游戏默认主角风。', {}),
  style('02', 'chibi', 'Q 版大头', '壳缩小、头放大，眼睛更圆，呆萌手办比例。', {
    palette: {
      base: '#3f7a5e',
      plateA: '#4f8f72',
      plateB: '#6fae8d',
      seam: '#1f3a2c',
      accent: '#f0d06a',
      skin: '#7fc09c',
      belly: '#e7f2d8',
      rim: '#f0d06a',
      eye: '#1f261f',
      marking: '#d8ecae',
    },
    headScale: 1.5,
    eyeScale: 1.6,
    legScale: 0.9,
  }),
  style('03', 'realistic', '写实比例', '小头竖瞳、深色甲片，按真实淡水龟收窄头颈。', {
    palette: {
      base: '#3b3a22',
      plateA: '#4b4a2c',
      plateB: '#6c6a3c',
      seam: '#1a1a0e',
      accent: '#b7a95c',
      skin: '#7c7a4a',
      belly: '#d9cfa2',
      rim: '#b7a95c',
      eye: '#c9a13a',
      marking: '#8e8a55',
    },
    headScale: 0.8,
    eyeScale: 0.6,
    legScale: 1.06,
    eyes: 'slit',
    roughness: 0.66,
  }),
  style('04', 'lowpoly', '低多边形', '硬切面、扁平着色，独立游戏常见的省面风格。', {
    palette: {
      base: '#47502a',
      plateA: '#5f6b37',
      plateB: '#7d8a48',
      seam: '#232815',
      accent: '#c3b45f',
      skin: '#8b9557',
      belly: '#e3dcb4',
      rim: '#c3b45f',
      eye: '#20231a',
      marking: '#a8b06a',
    },
    eyes: 'dot',
    roughness: 0.82,
    flat: true,
  }),
  style('05', 'clay', '黏土手办', '全哑光、粗脚掌、豆豆眼，像捏出来的软陶摆件。', {
    palette: {
      base: '#a86c45',
      plateA: '#c98f63',
      plateB: '#ddab7d',
      seam: '#7a4c30',
      accent: '#a86c45',
      skin: '#e2b184',
      belly: '#f5e2bf',
      rim: '#a86c45',
      eye: '#3a2a20',
      marking: '#f0cba4',
    },
    headScale: 1.15,
    eyeScale: 0.85,
    legScale: 1.35,
    eyes: 'dot',
    roughness: 1,
  }),
  style('06', 'bronze', '青铜雕塑', '金属铸造、铜绿锈色，博物馆标本质感。', {
    palette: {
      base: '#6b572f',
      plateA: '#8a7038',
      plateB: '#9c8044',
      seam: '#463820',
      accent: '#5f9b86',
      skin: '#8a7038',
      belly: '#6f5a2e',
      rim: '#5f9b86',
      eye: '#2f2818',
      marking: '#5f9b86',
    },
    eyes: 'dot',
    metalness: 0.4,
    roughness: 0.4,
  }),
  style('07', 'ink', '水墨国风', '米白甲面、墨线勾边、头顶朱砂，国画描边渲染。', {
    palette: {
      base: '#cfc4a8',
      plateA: '#e6dcc2',
      plateB: '#eee5cd',
      seam: '#3a342c',
      accent: '#b23a2f',
      skin: '#cfc2a4',
      belly: '#f5eedd',
      rim: '#3a342c',
      eye: '#2a241c',
      marking: '#3a342c',
    },
    headScale: 1.05,
    eyeScale: 0.8,
    eyes: 'dot',
    roughness: 0.78,
    outline: true,
    inkMark: true,
  }),
  style('08', 'voxel', '体素方块', '阶梯甲、方块头、方块脚，像素游戏风。', {
    palette: {
      base: '#8a6a35',
      plateA: '#b08a55',
      plateB: '#c9a469',
      seam: '#6b5128',
      accent: '#e0c58c',
      skin: '#8aa05a',
      belly: '#e6d6ac',
      rim: '#8a6a35',
      eye: '#20211c',
      marking: '#e0c58c',
    },
    headScale: 1.2,
    eyeScale: 0.9,
    eyes: 'dot',
    shell: 'voxel',
    roughness: 0.9,
    flat: true,
  }),
  style('09', 'origami', '折纸纸艺', '二十面体折面甲壳与折痕线框，牛皮纸配色。', {
    palette: {
      base: '#9c6b3c',
      plateA: '#c9a36a',
      plateB: '#e3c78f',
      seam: '#7a5228',
      accent: '#7f9f6a',
      skin: '#b98f5d',
      belly: '#f2e4c6',
      rim: '#9c6b3c',
      eye: '#2c241b',
      marking: '#7f9f6a',
    },
    headScale: 1.02,
    eyeScale: 0.75,
    eyes: 'dot',
    shell: 'faceted',
    roughness: 0.92,
    flat: true,
  }),
  style('10', 'mech', '机械赛博', '枪灰装甲、发光接缝与青色电子眼，硬边机械龟。', {
    palette: {
      base: '#3a434c',
      plateA: '#5a6672',
      plateB: '#6b7884',
      seam: '#20262c',
      accent: '#39d7ff',
      skin: '#3a434c',
      belly: '#59636b',
      rim: '#8ee6ff',
      eye: '#39d7ff',
      marking: '#39d7ff',
    },
    headScale: 1,
    eyeScale: 0.9,
    eyes: 'glow',
    shell: 'mech',
    metalness: 0.4,
    roughness: 0.34,
    emissive: '#39d7ff',
  }),
];

export const DEFAULT_MODEL_STYLE = MODEL_STYLES[0].id;

export function modelStyleOf(id: string): ModelStyle {
  return MODEL_STYLES.find((item) => item.id === id) ?? MODEL_STYLES[0];
}
