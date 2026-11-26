import { SPECIES } from './species';

/** 一个演化支（科 / 亚目）。 */
export interface Clade {
  key: string;
  label: string;
  latin: string;
  group: 'stem' | 'pleurodira' | 'cryptodira';
  extinct: boolean;
  species: string[];
}

/** 龟鳖目谱系：基干类群、侧颈龟亚目、曲颈龟亚目。 */
export const CLADES: Clade[] = [
  {
    key: 'stem',
    label: '基干龟类',
    latin: 'Stem Testudines',
    group: 'stem',
    extinct: true,
    species: ['eunotosaurus_africanus', 'odontochelys_semitestacea', 'proganochelys_quenstedti'],
  },
  {
    key: 'baenidae',
    label: '包甲龟科',
    latin: 'Baenidae',
    group: 'stem',
    extinct: true,
    species: ['baena_arenosa'],
  },
  {
    key: 'mesozoic',
    label: '中生代原始龟类',
    latin: 'Mesozoic Testudines',
    group: 'stem',
    extinct: true,
    species: ['sinemys_lens', 'manchurochelys_manchoukuoensis'],
  },
  {
    key: 'podocnemididae',
    label: '侧颈龟科',
    latin: 'Podocnemididae',
    group: 'pleurodira',
    extinct: false,
    species: ['carbonemys_cofrinii', 'stupendemys_geographicus'],
  },
  {
    key: 'cheloniidae',
    label: '海龟总科',
    latin: 'Chelonioidea',
    group: 'cryptodira',
    extinct: false,
    species: [
      'chelonia_mydas',
      'eretmochelys_imbricata',
      'caretta_caretta',
      'dermochelys_coriacea',
      'archelon_ischyros',
      'protostega_gigas',
    ],
  },
  {
    key: 'testudinidae',
    label: '陆龟科',
    latin: 'Testudinidae',
    group: 'cryptodira',
    extinct: false,
    species: [
      'testudo_hermanni',
      'testudo_graeca',
      'testudo_atlas',
      'centrochelys_sulcata',
      'astrochelys_radiata',
      'stigmochelys_pardalis',
    ],
  },
  {
    key: 'emydidae',
    label: '泽龟科',
    latin: 'Emydidae',
    group: 'cryptodira',
    extinct: false,
    species: ['trachemys_scripta', 'graptemys_geographica', 'terrapene_carolina'],
  },
  {
    key: 'geoemydidae',
    label: '地龟科',
    latin: 'Geoemydidae',
    group: 'cryptodira',
    extinct: false,
    species: [
      'mauremys_reevesii',
      'mauremys_mutica',
      'mauremys_sinensis',
      'cuora_flavomarginata',
      'cuora_trifasciata',
      'cuora_mccordi',
      'sacalia_quadriocellata',
      'geoclemys_hamiltonii',
    ],
  },
  {
    key: 'chelydridae',
    label: '鳄龟科',
    latin: 'Chelydridae',
    group: 'cryptodira',
    extinct: false,
    species: ['chelydra_serpentina', 'macrochelys_temminckii'],
  },
  {
    key: 'kinosternidae',
    label: '动胸龟科',
    latin: 'Kinosternidae',
    group: 'cryptodira',
    extinct: false,
    species: ['sternotherus_odoratus', 'kinosternon_scorpioides'],
  },
  {
    key: 'platysternidae',
    label: '平胸龟科',
    latin: 'Platysternidae',
    group: 'cryptodira',
    extinct: false,
    species: ['platysternon_megacephalum'],
  },
  {
    key: 'trionychidae',
    label: '鳖科',
    latin: 'Trionychidae',
    group: 'cryptodira',
    extinct: false,
    species: ['apalone_ferox', 'pelodiscus_sinensis', 'palea_steindachneri'],
  },
  {
    key: 'meiolaniidae',
    label: '卷角龟科',
    latin: 'Meiolaniidae',
    group: 'cryptodira',
    extinct: true,
    species: ['meiolania_platyceps'],
  },
];

export const CLADE_GROUPS: { key: Clade['group']; label: string; latin: string; note: string }[] = [
  {
    key: 'stem',
    label: '基干类群',
    latin: 'Stem Testudines',
    note: '从半甲齿龟到原颚龟，龟甲与颈椎的雏形逐步成型。',
  },
  {
    key: 'pleurodira',
    label: '侧颈龟亚目',
    latin: 'Pleurodira',
    note: '靠转头把脖子侧向缩进壳内，南半球的淡水巨龟多属于此支。',
  },
  {
    key: 'cryptodira',
    label: '曲颈龟亚目',
    latin: 'Cryptodira',
    note: '脖子呈 S 形直线回缩，涵盖今天绝大多数的海龟、陆龟与淡水龟。',
  },
];

/** 地质年代时间轴，按物种首次出现的年代归档。 */
export interface EraStage {
  key: string;
  label: string;
  span: string;
  millionYearsAgo: number;
  species: string[];
  note: string;
}

export const ERA_STAGES: EraStage[] = [
  {
    key: 'triassic',
    label: '三叠纪',
    span: '2.52–2.01 亿年前',
    millionYearsAgo: 252,
    species: ['eunotosaurus_africanus', 'odontochelys_semitestacea', 'proganochelys_quenstedti'],
    note: '龟鳖目起源：肋骨加宽、腹甲先行，半甲齿龟还保留着牙齿。',
  },
  {
    key: 'jurassic',
    label: '侏罗纪',
    span: '2.01–1.45 亿年前',
    millionYearsAgo: 201,
    species: ['sinemys_lens', 'manchurochelys_manchoukuoensis'],
    note: '东亚淡水龟类多样化，中国龟的壳缘出现锯齿状结构。',
  },
  {
    key: 'cretaceous',
    label: '白垩纪',
    span: '1.45–0.66 亿年前',
    millionYearsAgo: 145,
    species: ['archelon_ischyros', 'protostega_gigas', 'baena_arenosa'],
    note: '海洋与淡水同时出现巨型化，始祖龟的翼状前肢适应远洋生活。',
  },
  {
    key: 'paleogene',
    label: '古近纪',
    span: '0.66–0.23 亿年前',
    millionYearsAgo: 66,
    species: ['carbonemys_cofrinii', 'stupendemys_geographicus'],
    note: '南美淡水系统孕育出壳长两米级的侧颈巨龟。',
  },
  {
    key: 'quaternary',
    label: '第四纪',
    span: '258–1.2 万年前',
    millionYearsAgo: 2.58,
    species: ['testudo_atlas', 'meiolania_platyceps'],
    note: '冰期与岛屿隔离塑造出巨型陆龟与带角的卷角龟。',
  },
  {
    key: 'modern',
    label: '现代',
    span: '至今',
    millionYearsAgo: 0,
    species: SPECIES.filter((item) => item.era !== 'prehistoric').map((item) => item.code),
    note: '现存 300 余种龟鳖，超过一半受到栖息地丧失与非法贸易威胁。',
  },
];

/** 按代码取物种，缺失时回退到第一个物种。 */
export function speciesByCode(code: string) {
  return SPECIES.find((item) => item.code === code) ?? SPECIES[0];
}

export const EVOLUTION_STATS = {
  total: SPECIES.length,
  prehistoric: SPECIES.filter((item) => item.isExtinct).length,
  modern: SPECIES.filter((item) => !item.isExtinct).length,
  threatened: SPECIES.filter((item) => ['CR', 'EN', 'VU'].includes(item.iucn)).length,
  clades: CLADES.length,
};
