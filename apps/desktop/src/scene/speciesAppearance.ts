/**
 * 物种外观表：把 40 个物种的甲形、配色、头颈、四肢、尾和纹样整理成可渲染参数。
 * 这里只放纯数据与纯函数，方便单元测试，不依赖 three。
 */

export type RigKind =
  | 'aquatic'
  | 'semi'
  | 'terrestrial'
  | 'sea'
  | 'softshell'
  | 'box'
  | 'mud'
  | 'tortoise'
  | 'fossil';

export type LifeStage = 'hatchling' | 'juvenile' | 'adult' | 'senior';

export type ShellTextureKind = 'scutes' | 'leather' | 'fossil' | 'ribs' | 'plastron';

export type PatternKind =
  | 'radial'
  | 'concentric'
  | 'marbled'
  | 'reticulated'
  | 'starburst'
  | 'spots'
  | 'lines'
  | 'plain';

export type LimbKind = 'webbed' | 'clawed' | 'columnar' | 'flipper' | 'paddle';

export type SnoutKind = 'short' | 'long' | 'beak' | 'tube' | 'big';

export type HeadMark = 'none' | 'ear' | 'eyes' | 'stripe' | 'spots';

export interface Palette {
  /** 甲缝与底色 */
  base: string;
  plateA: string;
  plateB: string;
  seam: string;
  /** 缘盾与点缀色 */
  accent: string;
  skin: string;
  belly: string;
  rim: string;
  eye: string;
  /** 红耳斑等面部色块 */
  ear: string | null;
  /** 斑点、条纹、星芒使用的颜色 */
  marking: string | null;
}

export interface SpeciesLook {
  code: string;
  rig: RigKind;
  palette: Palette;
  pattern: PatternKind;
  texture: ShellTextureKind;
  /** 本地单位下的壳半宽 / 半高 / 半长，成体基准 */
  shellWidth: number;
  shellHeight: number;
  shellLength: number;
  keel: number;
  margin: boolean;
  serrated: boolean;
  spikes: boolean;
  hinge: boolean;
  horns: boolean;
  /** 颈长、头大小（相对基准） */
  neckLength: number;
  headSize: number;
  snout: SnoutKind;
  headMark: HeadMark;
  limb: LimbKind;
  limbScale: number;
  tailLength: number;
  tailThick: number;
  tailSerrated: boolean;
  plastron: 'full' | 'small';
}

type Shape = Omit<SpeciesLook, 'code' | 'palette'>;

const RIG_PRESETS: Record<RigKind, Shape> = {
  aquatic: {
    rig: 'aquatic',
    pattern: 'concentric',
    texture: 'scutes',
    shellWidth: 0.34,
    shellHeight: 0.19,
    shellLength: 0.37,
    keel: 0,
    margin: false,
    serrated: false,
    spikes: false,
    hinge: false,
    horns: false,
    neckLength: 0.2,
    headSize: 1,
    snout: 'short',
    headMark: 'none',
    limb: 'webbed',
    limbScale: 1,
    tailLength: 0.1,
    tailThick: 0.045,
    tailSerrated: false,
    plastron: 'full',
  },
  semi: {
    rig: 'semi',
    pattern: 'plain',
    texture: 'scutes',
    shellWidth: 0.33,
    shellHeight: 0.22,
    shellLength: 0.35,
    keel: 0,
    margin: true,
    serrated: false,
    spikes: false,
    hinge: true,
    horns: false,
    neckLength: 0.19,
    headSize: 1.02,
    snout: 'short',
    headMark: 'none',
    limb: 'clawed',
    limbScale: 1,
    tailLength: 0.08,
    tailThick: 0.04,
    tailSerrated: false,
    plastron: 'full',
  },
  terrestrial: {
    rig: 'terrestrial',
    pattern: 'concentric',
    texture: 'scutes',
    shellWidth: 0.36,
    shellHeight: 0.26,
    shellLength: 0.38,
    keel: 0,
    margin: false,
    serrated: false,
    spikes: false,
    hinge: false,
    horns: false,
    neckLength: 0.16,
    headSize: 1,
    snout: 'short',
    headMark: 'none',
    limb: 'clawed',
    limbScale: 1,
    tailLength: 0.07,
    tailThick: 0.045,
    tailSerrated: false,
    plastron: 'full',
  },
  sea: {
    rig: 'sea',
    pattern: 'radial',
    texture: 'scutes',
    shellWidth: 0.36,
    shellHeight: 0.1,
    shellLength: 0.42,
    keel: 0,
    margin: false,
    serrated: false,
    spikes: false,
    hinge: false,
    horns: false,
    neckLength: 0.13,
    headSize: 1.08,
    snout: 'short',
    headMark: 'none',
    limb: 'flipper',
    limbScale: 1,
    tailLength: 0.04,
    tailThick: 0.035,
    tailSerrated: false,
    plastron: 'full',
  },
  softshell: {
    rig: 'softshell',
    pattern: 'spots',
    texture: 'leather',
    shellWidth: 0.34,
    shellHeight: 0.08,
    shellLength: 0.4,
    keel: 0,
    margin: false,
    serrated: false,
    spikes: false,
    hinge: false,
    horns: false,
    neckLength: 0.28,
    headSize: 1.05,
    snout: 'tube',
    headMark: 'none',
    limb: 'paddle',
    limbScale: 1,
    tailLength: 0.08,
    tailThick: 0.035,
    tailSerrated: false,
    plastron: 'full',
  },
  box: {
    rig: 'box',
    pattern: 'plain',
    texture: 'scutes',
    shellWidth: 0.32,
    shellHeight: 0.23,
    shellLength: 0.34,
    keel: 0,
    margin: false,
    serrated: false,
    spikes: false,
    hinge: true,
    horns: false,
    neckLength: 0.18,
    headSize: 1.02,
    snout: 'short',
    headMark: 'none',
    limb: 'clawed',
    limbScale: 1,
    tailLength: 0.08,
    tailThick: 0.04,
    tailSerrated: false,
    plastron: 'full',
  },
  mud: {
    rig: 'mud',
    pattern: 'plain',
    texture: 'scutes',
    shellWidth: 0.28,
    shellHeight: 0.18,
    shellLength: 0.31,
    keel: 1,
    margin: false,
    serrated: false,
    spikes: false,
    hinge: false,
    horns: false,
    neckLength: 0.18,
    headSize: 1.08,
    snout: 'short',
    headMark: 'none',
    limb: 'clawed',
    limbScale: 1,
    tailLength: 0.12,
    tailThick: 0.04,
    tailSerrated: false,
    plastron: 'full',
  },
  tortoise: {
    rig: 'tortoise',
    pattern: 'plain',
    texture: 'scutes',
    shellWidth: 0.38,
    shellHeight: 0.28,
    shellLength: 0.39,
    keel: 0,
    margin: false,
    serrated: false,
    spikes: false,
    hinge: false,
    horns: false,
    neckLength: 0.14,
    headSize: 1,
    snout: 'short',
    headMark: 'none',
    limb: 'columnar',
    limbScale: 1,
    tailLength: 0.05,
    tailThick: 0.05,
    tailSerrated: false,
    plastron: 'full',
  },
  fossil: {
    rig: 'fossil',
    pattern: 'plain',
    texture: 'fossil',
    shellWidth: 0.36,
    shellHeight: 0.18,
    shellLength: 0.37,
    keel: 0,
    margin: false,
    serrated: false,
    spikes: false,
    hinge: false,
    horns: false,
    neckLength: 0.16,
    headSize: 1,
    snout: 'short',
    headMark: 'none',
    limb: 'clawed',
    limbScale: 1,
    tailLength: 0.12,
    tailThick: 0.045,
    tailSerrated: false,
    plastron: 'full',
  },
};

function pal(
  base: string,
  plateA: string,
  plateB: string,
  seam: string,
  accent: string,
  skin: string,
  belly: string,
  rim: string,
  extra: Partial<Pick<Palette, 'eye' | 'ear' | 'marking'>> = {},
): Palette {
  return {
    base,
    plateA,
    plateB,
    seam,
    accent,
    skin,
    belly,
    rim,
    eye: extra.eye ?? '#241d16',
    ear: extra.ear ?? null,
    marking: extra.marking ?? null,
  };
}

interface SpeciesEntry extends Partial<Shape> {
  rig: RigKind;
  palette: Palette;
}

/** 40 个物种的差异化外观。未写出的字段沿用所属 rig 预设。 */
const SPECIES_LOOK: Record<string, SpeciesEntry> = {
  mauremys_reevesii: {
    rig: 'aquatic',
    palette: pal('#3d4a2b', '#6b7d45', '#55683a', '#1d2314', '#d6c25f', '#7d8c4f', '#e8dcaa', '#c9b95c', {
      marking: '#d9c766',
    }),
    pattern: 'concentric',
    keel: 3,
    headMark: 'stripe',
  },
  cuora_flavomarginata: {
    rig: 'semi',
    palette: pal('#2f1e14', '#5b3d29', '#452c1c', '#170d08', '#e8b74f', '#d7a85a', '#f2e5b8', '#edc25c', {
      marking: '#f0c75a',
    }),
    margin: true,
    hinge: true,
    headMark: 'stripe',
  },
  trachemys_scripta: {
    rig: 'aquatic',
    palette: pal('#2f5c2c', '#5f9a4e', '#4a7f3d', '#14300f', '#dfe36b', '#5f9448', '#efe7ac', '#d4d95f', {
      ear: '#d8382b',
      marking: '#e7e872',
    }),
    pattern: 'lines',
    headMark: 'ear',
  },
  chelydra_serpentina: {
    rig: 'aquatic',
    palette: pal('#2d2a20', '#4a4230', '#3a3325', '#12100a', '#7a6c4d', '#5d5545', '#cbbd95', '#7e7254'),
    shellHeight: 0.14,
    keel: 3,
    spikes: true,
    neckLength: 0.26,
    headSize: 1.2,
    tailLength: 0.22,
    tailThick: 0.05,
    tailSerrated: true,
    plastron: 'small',
  },
  centrochelys_sulcata: {
    rig: 'terrestrial',
    palette: pal('#8a6a38', '#c6a367', '#b08c52', '#4a3418', '#e2cb96', '#c9ab79', '#e6d6ac', '#d9c08a'),
    shellHeight: 0.3,
    limb: 'columnar',
  },
  testudo_hermanni: {
    rig: 'terrestrial',
    palette: pal('#4a421f', '#82713a', '#6b5c2c', '#1f1a0b', '#d8c46b', '#a39a63', '#e9dfb2', '#cbb85e'),
    pattern: 'concentric',
  },
  astrochelys_radiata: {
    rig: 'terrestrial',
    palette: pal('#241f14', '#3a3121', '#2f2819', '#0e0b07', '#f4cf4f', '#d5b45e', '#f2e4b4', '#f0c94a', {
      marking: '#f6d65a',
    }),
    pattern: 'starburst',
    shellHeight: 0.3,
    limb: 'clawed',
  },
  sternotherus_odoratus: {
    rig: 'aquatic',
    palette: pal('#2a251b', '#473d2b', '#372f21', '#100d08', '#8d7a55', '#5b503c', '#dccca4', '#8c7a57'),
    pattern: 'plain',
    shellWidth: 0.29,
    shellLength: 0.32,
    shellHeight: 0.17,
    keel: 1,
    headSize: 1.1,
  },
  graptemys_geographica: {
    rig: 'aquatic',
    palette: pal('#35452a', '#5c7340', '#4a5e34', '#16200f', '#e3dc79', '#6f854c', '#ece3b4', '#d5cd6d', {
      marking: '#e6dd7c',
    }),
    pattern: 'lines',
    keel: 3,
    shellHeight: 0.17,
  },
  cuora_trifasciata: {
    rig: 'semi',
    palette: pal('#1f140f', '#452a1e', '#342017', '#0c0705', '#e0bb55', '#a9714f', '#f0e0ae', '#dcb14e'),
    pattern: 'plain',
    keel: 3,
    margin: true,
    hinge: true,
    headMark: 'stripe',
  },
  chelonia_mydas: {
    rig: 'sea',
    palette: pal('#3d4a2c', '#7a7a4a', '#5f6440', '#1d2415', '#cfc07a', '#6f7d4f', '#e8dfb2', '#cfc383'),
    pattern: 'marbled',
  },
  eretmochelys_imbricata: {
    rig: 'sea',
    palette: pal('#4a2c17', '#a06a2f', '#7d4f22', '#24140a', '#f0c063', '#b08b59', '#e6cfa0', '#d9a44e', {
      marking: '#f0c063',
    }),
    pattern: 'marbled',
    snout: 'beak',
  },
  caretta_caretta: {
    rig: 'sea',
    palette: pal('#4a271a', '#8f5231', '#74401f', '#24100a', '#d9a05e', '#b58252', '#e7cfa3', '#cf9a5c'),
    pattern: 'concentric',
    headSize: 1.2,
    shellWidth: 0.38,
  },
  dermochelys_coriacea: {
    rig: 'sea',
    palette: pal('#1f2a33', '#2d3a44', '#26323b', '#0b1115', '#d8e4e8', '#232b30', '#b9c4c2', '#4a5a62', {
      marking: '#dbe6ea',
    }),
    texture: 'leather',
    pattern: 'spots',
    shellWidth: 0.4,
    shellHeight: 0.08,
    shellLength: 0.46,
    keel: 7,
    headSize: 1.05,
    snout: 'beak',
  },
  macrochelys_temminckii: {
    rig: 'aquatic',
    palette: pal('#26241c', '#3c382b', '#2f2b21', '#0c0b08', '#6b5f44', '#4c4636', '#b9ab84', '#6a5f47'),
    shellHeight: 0.16,
    keel: 3,
    spikes: true,
    neckLength: 0.16,
    headSize: 1.35,
    snout: 'big',
    tailLength: 0.2,
    tailThick: 0.055,
    tailSerrated: true,
    plastron: 'small',
  },
  apalone_ferox: {
    rig: 'softshell',
    palette: pal('#6b6142', '#8b7f57', '#7a6e4b', '#3a321f', '#c9bd8d', '#a99a6d', '#e4d9b2', '#b7a878', {
      marking: '#4a4028',
    }),
    pattern: 'spots',
    neckLength: 0.3,
  },
  pelodiscus_sinensis: {
    rig: 'softshell',
    palette: pal('#3f482c', '#55603a', '#48522f', '#1c2113', '#8c9a5c', '#5c6640', '#d8cba0', '#7d8a52', {
      marking: '#2d3520',
    }),
    pattern: 'marbled',
  },
  palea_steindachneri: {
    rig: 'softshell',
    palette: pal('#33341f', '#4a4a2a', '#3c3c22', '#14150b', '#c9b356', '#6f6a45', '#ded1a8', '#b7a453', {
      marking: '#e0cb63',
    }),
    pattern: 'spots',
    neckLength: 0.26,
  },
  platysternon_megacephalum: {
    rig: 'aquatic',
    palette: pal('#3a2c1d', '#5a452c', '#4a3722', '#17100a', '#a5854e', '#8a6a45', '#dfcda3', '#9a7a4c'),
    pattern: 'plain',
    shellWidth: 0.3,
    shellHeight: 0.1,
    shellLength: 0.33,
    headSize: 1.45,
    snout: 'big',
    neckLength: 0.18,
    limb: 'clawed',
    tailLength: 0.16,
  },
  sacalia_quadriocellata: {
    rig: 'aquatic',
    palette: pal('#39401f', '#5b6335', '#4a522b', '#181d0d', '#d8cf72', '#6c7342', '#e6dcae', '#c9c066', {
      marking: '#e8e2a0',
    }),
    pattern: 'plain',
    shellWidth: 0.3,
    shellLength: 0.32,
    headMark: 'eyes',
  },
  cuora_mccordi: {
    rig: 'box',
    palette: pal('#2b1d14', '#4d3624', '#3b2718', '#120b07', '#e5c261', '#c79a58', '#f0e2b6', '#e0bb58'),
    margin: true,
    hinge: true,
  },
  mauremys_mutica: {
    rig: 'aquatic',
    palette: pal('#41452a', '#6a6f42', '#565c35', '#1c2012', '#dccf6a', '#8a8a52', '#efe4b6', '#d5c96a', {
      marking: '#e0d474',
    }),
    keel: 1,
    headMark: 'stripe',
  },
  mauremys_sinensis: {
    rig: 'aquatic',
    palette: pal('#3a3f25', '#5f6739', '#4c542d', '#181d0e', '#cfc464', '#6f7548', '#e7dcae', '#c6bb5f', {
      marking: '#d8cd6b',
    }),
    pattern: 'lines',
    keel: 3,
    headMark: 'stripe',
  },
  geoclemys_hamiltonii: {
    rig: 'aquatic',
    palette: pal('#17171a', '#26262a', '#1f1f23', '#060607', '#e8d25a', '#33343a', '#c9c2a0', '#8a7a3f', {
      marking: '#f0dc60',
    }),
    pattern: 'spots',
    keel: 3,
    headMark: 'spots',
  },
  kinosternon_scorpioides: {
    rig: 'mud',
    palette: pal('#2e281e', '#463c2c', '#382f22', '#120f0a', '#8f7c53', '#6a5a41', '#d6c6a0', '#8a7850'),
    tailLength: 0.18,
    tailThick: 0.035,
  },
  terrapene_carolina: {
    rig: 'box',
    palette: pal('#2a2418', '#5a4a2a', '#45381f', '#110d07', '#e3c85a', '#b06a3c', '#e8d7a6', '#d3b653', {
      marking: '#e9d774',
    }),
    pattern: 'spots',
    hinge: true,
    keel: 1,
  },
  testudo_graeca: {
    rig: 'tortoise',
    palette: pal('#4a4526', '#7b7040', '#665c33', '#201c0d', '#d0be6b', '#a89a6a', '#e8dcb0', '#c4b260'),
    pattern: 'concentric',
  },
  stigmochelys_pardalis: {
    rig: 'tortoise',
    palette: pal('#b08f56', '#d6bb82', '#c2a469', '#5a4422', '#f0dfae', '#cbb083', '#ecdfb4', '#d8c390', {
      marking: '#3a2c17',
    }),
    pattern: 'spots',
    shellHeight: 0.3,
    limb: 'columnar',
  },
  archelon_ischyros: {
    rig: 'fossil',
    palette: pal('#4a4438', '#6a6252', '#585244', '#241f18', '#a89a7c', '#5d5648', '#c9bfa4', '#8a8068'),
    shellWidth: 0.46,
    shellHeight: 0.1,
    shellLength: 0.46,
    limb: 'flipper',
    tailLength: 0.04,
  },
  protostega_gigas: {
    rig: 'fossil',
    palette: pal('#48443a', '#645e4e', '#544f42', '#221e18', '#a0937a', '#5a5448', '#c4bba2', '#857b64'),
    shellWidth: 0.42,
    shellHeight: 0.09,
    shellLength: 0.44,
    limb: 'flipper',
    tailLength: 0.04,
  },
  carbonemys_cofrinii: {
    rig: 'fossil',
    palette: pal('#3f3a2a', '#5a5138', '#4a432e', '#1c1910', '#9c8d63', '#544a38', '#bdb08c', '#7d7154'),
    shellWidth: 0.44,
    shellHeight: 0.22,
    shellLength: 0.44,
    headSize: 1.1,
    neckLength: 0.18,
  },
  stupendemys_geographicus: {
    rig: 'fossil',
    palette: pal('#3b3d31', '#555744', '#484a39', '#191b13', '#8e9070', '#4c4e3d', '#b4b596', '#76785c'),
    shellWidth: 0.46,
    shellHeight: 0.2,
    shellLength: 0.44,
    headSize: 1.15,
    neckLength: 0.2,
  },
  proganochelys_quenstedti: {
    rig: 'fossil',
    palette: pal('#4a4436', '#665d48', '#56503d', '#221e16', '#9e9276', '#5c5545', '#bcb296', '#82785f'),
    spikes: true,
    shellWidth: 0.34,
    shellHeight: 0.2,
    tailLength: 0.14,
  },
  odontochelys_semitestacea: {
    rig: 'fossil',
    palette: pal('#453f33', '#5c5442', '#4f4838', '#1f1b14', '#93886c', '#575142', '#b2a98f', '#7a715a'),
    texture: 'plastron',
    shellWidth: 0.3,
    shellHeight: 0.06,
    shellLength: 0.32,
    headSize: 0.9,
    tailLength: 0.16,
  },
  meiolania_platyceps: {
    rig: 'fossil',
    palette: pal('#433d30', '#5f5644', '#514a3a', '#1d1a13', '#9a8d6d', '#544d3e', '#b8ae93', '#7d7460'),
    shellWidth: 0.4,
    shellHeight: 0.28,
    shellLength: 0.4,
    headSize: 1.3,
    horns: true,
    limb: 'columnar',
    tailLength: 0.08,
  },
  testudo_atlas: {
    rig: 'fossil',
    palette: pal('#4a4330', '#6b6044', '#5a513a', '#221d13', '#a3936b', '#5e5540', '#c2b694', '#857a5c'),
    shellWidth: 0.4,
    shellHeight: 0.3,
    shellLength: 0.4,
    limb: 'columnar',
  },
  sinemys_lens: {
    rig: 'fossil',
    palette: pal('#454034', '#5f5845', '#524b3a', '#1f1b14', '#978b6c', '#575041', '#b5ab90', '#7c735c'),
    serrated: true,
    shellWidth: 0.3,
    shellHeight: 0.14,
    shellLength: 0.32,
  },
  manchurochelys_manchoukuoensis: {
    rig: 'fossil',
    palette: pal('#474234', '#615a46', '#544e3b', '#201c15', '#998d6d', '#585141', '#b6ac90', '#7e745c'),
    shellWidth: 0.32,
    shellHeight: 0.12,
    shellLength: 0.34,
  },
  baena_arenosa: {
    rig: 'fossil',
    palette: pal('#4b4536', '#665e49', '#57503c', '#221e16', '#9c8f6f', '#5a5343', '#bab094', '#80765e'),
    shellWidth: 0.32,
    shellHeight: 0.11,
    shellLength: 0.34,
  },
  eunotosaurus_africanus: {
    rig: 'fossil',
    palette: pal('#4d4736', '#6a614a', '#5a523d', '#231f16', '#a09472', '#5c5544', '#beb496', '#827860'),
    texture: 'ribs',
    shellWidth: 0.24,
    shellHeight: 0.06,
    shellLength: 0.3,
    headSize: 0.72,
    neckLength: 0.1,
    tailLength: 0.18,
  },
};

export interface StageProfile {
  key: LifeStage;
  label: string;
  short: string;
  /** 相对成体体长 */
  lengthRatio: number;
  headScale: number;
  eyeScale: number;
  /** 甲壳相对高/宽的轻微变化 */
  shellScale: number;
  /** 甲面褪色程度 0–1 */
  fade: number;
  /** 甲面粗糙度增量 */
  rough: number;
  note: string;
}

export const STAGES: LifeStage[] = ['hatchling', 'juvenile', 'adult', 'senior'];

export const STAGE_PROFILES: Record<LifeStage, StageProfile> = {
  hatchling: {
    key: 'hatchling',
    label: '幼体',
    short: '幼',
    lengthRatio: 0.2,
    headScale: 1.18,
    eyeScale: 1.32,
    shellScale: 1.04,
    fade: 0,
    rough: -0.04,
    note: '刚破壳不久，甲质柔软、头大眼大，甲色最鲜亮。',
  },
  juvenile: {
    key: 'juvenile',
    label: '亚成',
    short: '亚',
    lengthRatio: 0.58,
    headScale: 1.08,
    eyeScale: 1.14,
    shellScale: 1,
    fade: 0,
    rough: 0,
    note: '甲片开始硬化，花纹清晰，体型约为成体六成。',
  },
  adult: {
    key: 'adult',
    label: '成体',
    short: '成',
    lengthRatio: 1,
    headScale: 1,
    eyeScale: 1,
    shellScale: 1,
    fade: 0,
    rough: 0,
    note: '体长定型，甲色与甲形进入稳定状态。',
  },
  senior: {
    key: 'senior',
    label: '老年',
    short: '老',
    lengthRatio: 1,
    headScale: 1,
    eyeScale: 0.94,
    shellScale: 1,
    fade: 0.32,
    rough: 0.14,
    note: '甲面被岁月磨蚀、颜色变浅，行动明显迟缓。',
  },
};

function normalizeRig(rig?: string): RigKind {
  if (!rig) return 'aquatic';
  const key = rig.replace(/_v\d+$/, '');
  if (key === 'semi_aquatic') return 'semi';
  if (key in RIG_PRESETS) return key as RigKind;
  return 'aquatic';
}

/** 查表；未知物种回退到 rig 预设，保证一定有一份可渲染外观。 */
export function lookOf(code: string, rig?: string): SpeciesLook {
  const entry = SPECIES_LOOK[code];
  const kind = entry?.rig ?? normalizeRig(rig);
  const preset = RIG_PRESETS[kind];
  return {
    ...preset,
    ...(entry ?? {}),
    code,
    rig: kind,
    palette: entry?.palette ?? FALLBACK_PALETTES[kind],
  } as SpeciesLook;
}

export function hasSpeciesLook(code: string): boolean {
  return code in SPECIES_LOOK;
}

export function rigOf(code: string): RigKind {
  return SPECIES_LOOK[code]?.rig ?? 'aquatic';
}

const FALLBACK_PALETTES: Record<RigKind, Palette> = {
  aquatic: pal('#3d4a2b', '#6b7d45', '#55683a', '#1d2314', '#d6c25f', '#7d8c4f', '#e8dcaa', '#c9b95c'),
  semi: pal('#33241a', '#54402c', '#43311f', '#150e09', '#e2bf5c', '#c6a060', '#eee0b4', '#d8b45a'),
  terrestrial: pal('#5a4f22', '#7a6a34', '#6a5c2c', '#241f0d', '#cbb85e', '#8f8a55', '#e9dfb8', '#c9b65f'),
  sea: pal('#3d4a2c', '#7a7a4a', '#5f6440', '#1d2415', '#cfc07a', '#6f7d4f', '#e8dfb2', '#cfc383'),
  softshell: pal('#3f482c', '#55603a', '#48522f', '#1c2113', '#8c9a5c', '#5c6640', '#d8cba0', '#7d8a52'),
  box: pal('#2b2016', '#4d3a28', '#3b2c1c', '#120c07', '#e0bb58', '#c39a5c', '#efe0b2', '#d8b354'),
  mud: pal('#2e281e', '#463c2c', '#382f22', '#120f0a', '#8f7c53', '#6a5a41', '#d6c6a0', '#8a7850'),
  tortoise: pal('#4a4526', '#7b7040', '#665c33', '#201c0d', '#d0be6b', '#a89a6a', '#e8dcb0', '#c4b260'),
  fossil: pal('#4a4436', '#665d48', '#56503d', '#221e16', '#9e9276', '#5c5545', '#bcb296', '#82785f'),
};

/** 成长度 → 生命阶段。 */
export function stageForGrowth(growth: number): LifeStage {
  if (growth < 15) return 'hatchling';
  if (growth < 60) return 'juvenile';
  if (growth < 92) return 'adult';
  return 'senior';
}

/** 成长度 → 体长占成体的比例，前期长得快、后期趋缓。 */
export function growthSizeRatio(growth: number): number {
  const g = Math.min(100, Math.max(0, growth)) / 100;
  return 0.2 + 0.8 * (1 - (1 - g) ** 1.6);
}

export function averageAdultCm(adultSizeCm: number[]): number {
  return (adultSizeCm[0] + adultSizeCm[1]) / 2;
}

export function carapaceLengthCm(adultSizeCm: number[], growth: number): number {
  return averageAdultCm(adultSizeCm) * growthSizeRatio(growth);
}

export function stageCarapaceCm(adultSizeCm: number[], stage: LifeStage): number {
  return averageAdultCm(adultSizeCm) * STAGE_PROFILES[stage].lengthRatio;
}

/** 把真实体长（cm）换成场景世界单位；壳长用来抵消本地建模尺寸。 */
export function worldScaleFor(sizeCm: number, shellLength: number, unitPerCm = 0.014): number {
  const scale = (sizeCm * unitPerCm) / Math.max(0.1, shellLength);
  return Math.min(4.2, Math.max(0.16, scale));
}
