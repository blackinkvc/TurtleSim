import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SPECIES } from './data/species';
import { formatCoins, type Appraisal, type EconomyView } from './lib/economy';
import { licenseGate, type KeeperView } from './lib/keeper';
import { type Quality } from './lib/quality';
import { Codex } from './screens/Codex';
import { Evolution } from './screens/Evolution';
import { Genetics } from './screens/Genetics';
import { Market } from './screens/Market';
import { Protection } from './screens/Protection';
import { RealJournal } from './screens/RealJournal';
import {
  TerrariumScene,
  type CameraFocus,
  type DecorItem,
  type GenomeLook,
  type TerrariumKit,
  type TurtleAction,
} from './scene/TerrariumScene';
import { DEFAULT_MODEL_STYLE, MODEL_STYLES } from './scene/modelStyles';
import type { PerfStats } from './scene/PerfProbe';

interface RootPreview {
  code: string;
  speciesHash: number;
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
  quality: number;
  rarity: string;
  rarityLabel: string;
}

interface EnvValues {
  hotC: number;
  coolC: number;
  humidity: number;
  uvb: number;
}

interface DevicesView {
  heater: number;
  mister: number;
  lamp: number;
  filter: number;
}

interface AdaptationView {
  total: number;
  label: string;
  advice: string;
  temp: number;
  humidity: number;
  uvb: number;
  filtration: number;
}

interface HibernationView {
  active: boolean;
  progress: number;
  wakeRisk: number;
  supported: boolean;
}

interface TankSummary {
  id: number;
  name: string;
  species: string;
  kit: string;
  adaptation: number;
  adaptationLabel: string;
  active: boolean;
}

interface PetView {
  hunger: number;
  health: number;
  growth: number;
  stress: number;
  weightG: number;
  ageMinutes: number;
  envOk: boolean;
  status: string;
  hasPet?: boolean;
  cash?: number;
  reputation?: number;
  day?: number;
  species?: string;
  seed?: string;
  kit?: string;
  tankId?: number;
  environment?: EnvValues;
  effective?: EnvValues;
  devices?: DevicesView;
  adaptation?: AdaptationView;
  hibernation?: HibernationView;
  decor?: DecorItem[];
}

interface FeedReply {
  accepted: boolean;
  message: string;
  snapshot: PetView;
}

interface EconomyReply {
  spent?: number;
  earned?: number;
  message?: string;
  receipt?: { spent: number; earned: number; message: string };
  economy?: EconomyView;
  snapshot?: PetView;
}

interface SaveInfo {
  exists: boolean;
  updatedAt: number | null;
  path: string;
  schemaVersion: number;
}

interface LoadReply {
  loaded: boolean;
  updatedAt?: number;
  path?: string;
  snapshot?: PetView;
  economy?: EconomyView;
}

interface TanksReply {
  tanks: TankSummary[];
  activeId: number;
}

interface OfflineReply {
  report: {
    days: number;
    minutes: number;
    hibernating: boolean;
    hungerDelta: number;
    healthDelta: number;
    growthDelta: number;
    weightDelta: number;
  };
  snapshot: PetView;
  economy: EconomyView;
}

type FoodKey = 'leafy' | 'insect' | 'pellet';

const FOODS: { key: FoodKey; label: string }[] = [
  { key: 'leafy', label: '菜叶' },
  { key: 'insect', label: '昆虫' },
  { key: 'pellet', label: '龟粮' },
];

const KITS: { key: TerrariumKit; label: string }[] = [
  { key: 'aquatic', label: '水龟缸' },
  { key: 'rainforest', label: '雨林缸' },
  { key: 'marsh', label: '沼泽缸' },
  { key: 'desert', label: '沙漠缸' },
  { key: 'stream', label: '溪流缸' },
  { key: 'nursery', label: '保育箱' },
];

const DEVICES: { key: keyof DevicesView; label: string }[] = [
  { key: 'heater', label: '加热' },
  { key: 'mister', label: '雾化' },
  { key: 'lamp', label: 'UVB 灯' },
  { key: 'filter', label: '过滤' },
];

const DEVICE_LEVELS = ['关', '低', '中', '高'];

const SEASONS = ['春', '夏', '秋', '冬'];

/** 游戏内时间：一年 360 天，每季 90 天，从 2026 年春天开始。 */
function gameClock(day: number): string {
  const safeDay = Math.max(0, Math.floor(day));
  const year = 2026 + Math.floor(safeDay / 360);
  const dayOfYear = safeDay % 360;
  const season = SEASONS[Math.floor(dayOfYear / 90)] ?? '春';
  return `第 ${year} 年 · ${season}季 · 第 ${(dayOfYear % 90) + 1} 天`;
}

const DECOR_SPOTS: Record<string, { label: string; x: number; z: number; rot: number }> = {
  rock: { label: '晒石', x: 0.52, z: 0.2, rot: 0.3 },
  driftwood: { label: '沉木', x: 0.16, z: -0.34, rot: 0.7 },
  plant: { label: '水草', x: 0.88, z: 0.44, rot: 0 },
  hide: { label: '躲避', x: 0.6, z: -0.52, rot: 0 },
  dish: { label: '水碟', x: -0.8, z: 0.46, rot: 0 },
};

const BASE_ENV: EnvValues = { hotC: 30, coolC: 24, humidity: 70, uvb: 3 };
const BASE_DEVICES: DevicesView = { heater: 1, mister: 1, lamp: 1, filter: 1 };

const DEMO_ECON: EconomyView = {
  cash: 1200,
  reputation: 50,
  day: 0,
  sales: 0,
  hasPet: true,
  stockTotal: 0,
  stock: { leafy: 0, insect: 0, pellet: 0 },
  freezer: { level: 1, capacity: 16, nextUpgradeCost: 300 },
  pantry: [
    { key: 'leaf_plate', label: '菜叶拼盘', count: 0 },
    { key: 'insect_mix', label: '虫干拌粮', count: 0 },
    { key: 'balanced', label: '均衡营养餐', count: 0 },
  ],
  market: [
    { key: 'leafy', label: '菜叶', basePrice: 6, price: 6, owned: 0 },
    { key: 'insect', label: '昆虫', basePrice: 12, price: 12, owned: 0 },
    { key: 'pellet', label: '龟粮', basePrice: 9, price: 9, owned: 0 },
  ],
  recipes: [
    {
      key: 'leaf_plate',
      label: '菜叶拼盘',
      cost: 12,
      count: 0,
      ready: false,
      inputs: { leafy: 2, insect: 0, pellet: 0 },
    },
    {
      key: 'insect_mix',
      label: '虫干拌粮',
      cost: 21,
      count: 0,
      ready: false,
      inputs: { leafy: 0, insect: 1, pellet: 1 },
    },
    {
      key: 'balanced',
      label: '均衡营养餐',
      cost: 27,
      count: 0,
      ready: false,
      inputs: { leafy: 1, insect: 1, pellet: 1 },
    },
  ],
};

const DEMO_APPRAISAL: Appraisal = {
  price: 1380,
  reputationGain: 1.2,
  sellable: true,
  reason: '浏览器预览：静态示意估价',
  adoptCost: 270,
};

const FALLBACK_PET: PetView = {
  hunger: 70,
  health: 96,
  growth: 12,
  stress: 8,
  weightG: 180,
  ageMinutes: 0,
  envOk: true,
  status: '浏览器预览：静态示意值',
  hasPet: true,
  cash: 1200,
  reputation: 50,
  day: 0,
  species: 'mauremys_reevesii',
  seed: '20261126',
  kit: 'aquatic',
  tankId: 1,
  environment: BASE_ENV,
  effective: { hotC: 30, coolC: 24, humidity: 70, uvb: 3 },
  devices: BASE_DEVICES,
  adaptation: {
    total: 93.3,
    label: '极佳',
    advice: '环境稳定，保持日常维护即可',
    temp: 100,
    humidity: 100,
    uvb: 100,
    filtration: 33.3,
  },
  hibernation: { active: false, progress: 0, wakeRisk: 0, supported: true },
  decor: [],
};

const DEMO_TANKS: TankSummary[] = [
  {
    id: 1,
    name: '1 号缸',
    species: 'mauremys_reevesii',
    kit: 'aquatic',
    adaptation: 93.3,
    adaptationLabel: '极佳',
    active: true,
  },
];

const PATTERN_LABELS: Record<string, string> = {
  concentric: '同心纹',
  radial: '放射纹',
  marbled: '大理石纹',
  reticulated: '网纹',
};

function patternLabel(pattern: string): string {
  return PATTERN_LABELS[pattern] ?? pattern;
}

function formatTime(seconds: number | null | undefined): string {
  if (!seconds) return '暂无';
  return new Date(seconds * 1000).toLocaleString('zh-CN', { hour12: false });
}

function deriveAction(pet: PetView, eating: boolean): TurtleAction {
  if (eating) return 'eat';
  if (!pet.envOk || pet.hunger < 20) return 'walk';
  if (pet.hunger > 80) return 'bask';
  return 'idle';
}

const TICK_SECONDS = 5;
const EAT_MS = 2600;

export default function App() {
  const tauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

  const [view, setView] = useState<
    'terrarium' | 'market' | 'genetics' | 'codex' | 'evolution' | 'journal' | 'protection'
  >('terrarium');
  const [kit, setKit] = useState<TerrariumKit>('aquatic');
  const [focus, setFocus] = useState<CameraFocus>('wide');
  const [perf, setPerf] = useState<PerfStats>({ fps: 0, drawCalls: 0, triangles: 0 });
  const [quality, setQuality] = useState<Quality>(() => {
    if (typeof window === 'undefined') return 'high';
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    return coarse || window.innerWidth < 820 ? 'medium' : 'high';
  });
  const [coreVersion, setCoreVersion] = useState(tauri ? '连接中…' : '浏览器预览');
  const [species, setSpecies] = useState(SPECIES[0].code);
  const [modelStyle, setModelStyle] = useState(() => {
    try {
      return localStorage.getItem('turtlesim:model-style') ?? DEFAULT_MODEL_STYLE;
    } catch {
      return DEFAULT_MODEL_STYLE;
    }
  });
  const [seed, setSeed] = useState('20261126');
  useEffect(() => {
    try {
      localStorage.setItem('turtlesim:model-style', modelStyle);
    } catch {
      // 存储不可用时只影响下次启动的默认值
    }
  }, [modelStyle]);
  const [preview, setPreview] = useState<RootPreview | null>(null);
  const [error, setError] = useState('');

  const [pet, setPet] = useState<PetView>(FALLBACK_PET);
  const [econ, setEcon] = useState<EconomyView | null>(() => (tauri ? null : DEMO_ECON));
  const [appraisal, setAppraisal] = useState<Appraisal | null>(() =>
    tauri ? null : DEMO_APPRAISAL,
  );
  const [busy, setBusy] = useState(false);
  const [econNote, setEconNote] = useState('');
  const [food, setFood] = useState<FoodKey>('pellet');
  const [feedNote, setFeedNote] = useState('');
  const [eatUntil, setEatUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [saveInfo, setSaveInfo] = useState<SaveInfo | null>(null);
  const [saveNote, setSaveNote] = useState('');
  const [tanks, setTanks] = useState<TankSummary[]>(() => (tauri ? [] : DEMO_TANKS));
  const [envNote, setEnvNote] = useState('');
  const [offlineNote, setOfflineNote] = useState('');
  const [decorNote, setDecorNote] = useState('');
  const [keeper, setKeeper] = useState<KeeperView | null>(null);
  const [discovered, setDiscovered] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('turtlesim.codex');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const foodRef = useRef<FoodKey>(food);
  foodRef.current = food;
  const bootedRef = useRef(!tauri);

  // 手机端整页滚动，切换页签后回到顶部，避免沿用上一页的滚动位置
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  const recordSpecies = useCallback((code: string) => {
    setDiscovered((prev) => (prev.includes(code) ? prev : [...prev, code]));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('turtlesim.codex', JSON.stringify(discovered));
    } catch {
      // 浏览器禁用本地存储时静默跳过
    }
  }, [discovered]);

  const selectedSpecies = SPECIES.find((item) => item.code === species) ?? SPECIES[0];
  const parsedSeed = Number(seed);
  const safeSeed = Number.isSafeInteger(parsedSeed) && parsedSeed >= 0 ? parsedSeed : 0;

  const genomeLook = useMemo<GenomeLook | null>(() => {
    if (!preview) return null;
    return {
      pattern: preview.pattern,
      hue: preview.hue,
      saturation: preview.saturation,
      lightness: preview.lightness,
      extraScute: preview.extraScute,
      albino: preview.albino,
      sizeFactor: preview.sizeFactor,
      growthRing: preview.growthRing,
      shellRoundness: preview.shellRoundness,
      seamAlignment: preview.seamAlignment,
    };
  }, [preview]);

  const refreshEconomy = useCallback(async () => {
    if (!tauri) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const [economy, quote] = await Promise.all([
        invoke<EconomyView>('sim_economy'),
        invoke<Appraisal>('sim_appraise', {
          species,
          seed: safeSeed,
          speciesValue: selectedSpecies.baseValue,
          tradePolicy: selectedSpecies.tradePolicy,
          iucn: selectedSpecies.iucn,
        }),
      ]);
      setEcon(economy);
      setAppraisal(quote);
    } catch {
      // 内核未响应时保持上一份数据
    }
  }, [tauri, species, safeSeed, selectedSpecies]);

  const refreshKeeper = useCallback(async () => {
    if (!tauri) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      setKeeper(await invoke<KeeperView>('sim_keeper'));
    } catch {
      // 内核未响应时保留上一份执照信息
    }
  }, [tauri]);

  useEffect(() => {
    void refreshKeeper();
  }, [refreshKeeper, view]);

  const applyTank = useCallback((view: PetView) => {
    setPet(view);
    if (view.species) setSpecies(view.species);
    if (view.seed) setSeed(view.seed);
    if (view.kit) setKit(view.kit as TerrariumKit);
  }, []);

  // 启动时恢复活跃箱位，并拉取全部箱位概览。
  useEffect(() => {
    if (!tauri) return;
    let cancelled = false;
    (async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const loaded = await invoke<LoadReply>('sim_load');
        if (!cancelled && loaded.loaded && loaded.snapshot) {
          applyTank(loaded.snapshot);
          if (loaded.economy) setEcon(loaded.economy);
        }
        const list = await invoke<TanksReply>('sim_tanks');
        if (!cancelled) setTanks(list.tanks);
      } catch {
        // 首次启动无存档时静默跳过
      } finally {
        bootedRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tauri, applyTank]);

  // 物种 / 种子变化时同步给内核，适配度与外观都随之更新。
  useEffect(() => {
    if (!tauri || !bootedRef.current) return;
    const timer = window.setTimeout(() => {
      import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke<PetView>('sim_set_species', { species, seed }))
        .then((view) => setPet(view))
        .catch(() => undefined);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [tauri, species, seed]);

  const setEnvironment = useCallback(
    async (patch: Partial<EnvValues>) => {
      if (!tauri) {
        setEnvNote('浏览器预览未连接内核，请在 Tauri 窗口内调整');
        return;
      }
      const next = { ...(pet.environment ?? BASE_ENV), ...patch };
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const view = await invoke<PetView>('sim_set_environment', next);
        setPet(view);
        setEnvNote('');
      } catch (cause) {
        setEnvNote(typeof cause === 'string' ? cause : '环境调整失败');
      }
    },
    [tauri, pet.environment],
  );

  const cycleDevice = useCallback(
    async (key: keyof DevicesView) => {
      if (!tauri) {
        setEnvNote('浏览器预览未连接内核，请在 Tauri 窗口内调整');
        return;
      }
      const current = pet.devices ?? BASE_DEVICES;
      const next = { ...current, [key]: (current[key] + 1) % 4 };
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const view = await invoke<PetView>('sim_set_devices', next);
        setPet(view);
      } catch {
        setEnvNote('设备调整失败，内核未响应');
      }
    },
    [tauri, pet.devices],
  );

  const toggleHibernate = useCallback(async () => {
    if (!tauri) {
      setEnvNote('浏览器预览未连接内核');
      return;
    }
    const on = !(pet.hibernation?.active ?? false);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const view = await invoke<PetView>('sim_hibernate', { on });
      setPet(view);
      setEnvNote(on ? '已进入冬眠：代谢降低，保持低温稳定' : '已结束冬眠：环境回到舒适区间');
    } catch (cause) {
      setEnvNote(typeof cause === 'string' ? cause : '冬眠切换失败');
    }
  }, [tauri, pet.hibernation?.active]);

  const runOffline = useCallback(async () => {
    if (!tauri) {
      setOfflineNote('浏览器预览未连接内核');
      return;
    }
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<OfflineReply>('sim_offline', { days: 30 });
      setPet(reply.snapshot);
      setEcon(reply.economy);
      const report = reply.report;
      const sign = (value: number) => (value >= 0 ? '+' : '');
      setOfflineNote(
        `离线 ${report.days} 天：健康 ${sign(report.healthDelta)}${report.healthDelta} · 成长 +${report.growthDelta} · 体重 ${sign(report.weightDelta)}${report.weightDelta} g${report.hibernating ? ' · 冬眠中' : ''}`,
      );
    } catch (cause) {
      setOfflineNote(typeof cause === 'string' ? cause : '离线结算失败');
    }
  }, [tauri]);

  const toggleDecor = useCallback(
    async (key: string) => {
      if (!tauri) {
        setDecorNote('浏览器预览未连接内核');
        return;
      }
      const spot = DECOR_SPOTS[key];
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const view = await invoke<PetView>('sim_place_decor', {
          key,
          x: spot.x,
          z: spot.z,
          rot: spot.rot,
        });
        setPet(view);
        const placed = (view.decor ?? []).some((item) => item.key === key);
        setDecorNote(placed ? `已摆放${spot.label}` : `已收起${spot.label}`);
      } catch (cause) {
        setDecorNote(typeof cause === 'string' ? cause : '装饰操作失败');
      }
    },
    [tauri],
  );

  const clearDecor = useCallback(async () => {
    if (!tauri) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      setPet(await invoke<PetView>('sim_clear_decor'));
      setDecorNote('已清空装饰');
    } catch {
      setDecorNote('清空装饰失败');
    }
  }, [tauri]);

  const switchTank = useCallback(
    async (id: number) => {
      if (!tauri) return;
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const reply = await invoke<TanksReply & { snapshot: PetView }>('sim_switch_tank', { id });
        applyTank(reply.snapshot);
        setTanks(reply.tanks);
        setEnvNote(`已切换到 ${reply.tanks.find((item) => item.id === id)?.name ?? '箱位'}`);
      } catch (cause) {
        setEnvNote(typeof cause === 'string' ? cause : '切换箱位失败');
      }
    },
    [tauri, applyTank],
  );

  const createTank = useCallback(async () => {
    if (!tauri) return;
    const name = `${tanks.length + 1} 号缸`;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<TanksReply & { snapshot: PetView }>('sim_create_tank', {
        name,
        species,
        seed,
        kit,
      });
      applyTank(reply.snapshot);
      setTanks(reply.tanks);
      setEnvNote(`已新建 ${name}`);
    } catch (cause) {
      setEnvNote(typeof cause === 'string' ? cause : '新建箱位失败');
    }
  }, [tauri, tanks.length, species, seed, kit, applyTank]);

  const changeKit = useCallback(
    async (nextKit: TerrariumKit) => {
      setKit(nextKit);
      if (!tauri) return;
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        setPet(await invoke<PetView>('sim_set_kit', { kit: nextKit }));
      } catch {
        // 场景仍会按本地状态切换
      }
    },
    [tauri],
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!tauri) return;
    let cancelled = false;
    import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke<string>('sim_version'))
      .then((version) => {
        if (!cancelled) setCoreVersion(version);
      })
      .catch(() => {
        if (!cancelled) setCoreVersion('内核未响应');
      });
    return () => {
      cancelled = true;
    };
  }, [tauri]);

  // 物种或种子变化时自动推导根代码，让 3D 外观实时跟随基因。
  useEffect(() => {
    if (!tauri) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke<RootPreview>('preview_root_code', { species, seed: safeSeed }))
        .then((result) => {
          if (!cancelled) setPreview(result);
        })
        .catch(() => undefined);
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tauri, species, safeSeed]);

  // 每 5 秒推进 5 分钟模拟时间，把快照刷到界面。
  useEffect(() => {
    if (!tauri) return;
    let cancelled = false;
    let timer = 0;

    const step = async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const view = await invoke<PetView>('sim_tick', { minutes: TICK_SECONDS });
        if (!cancelled) setPet(view);
      } catch {
        if (!cancelled) setFeedNote('时间推进失败，内核未响应');
      }
    };

    import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke<PetView>('sim_snapshot'))
      .then((view) => {
        if (!cancelled) setPet(view);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) timer = window.setInterval(step, TICK_SECONDS * 1000);
      });

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [tauri]);

  // 启动时读取存档概况。
  useEffect(() => {
    if (!tauri) return;
    import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke<SaveInfo>('sim_save_info'))
      .then((info) => setSaveInfo(info))
      .catch(() => undefined);
  }, [tauri]);

  const handleFeed = useCallback(
    async (kind?: FoodKey) => {
      const chosen = kind ?? foodRef.current;
      setEatUntil(Date.now() + EAT_MS);
      if (!tauri) {
        setFeedNote('浏览器预览未连接内核，请在 Tauri 窗口内投喂');
        return;
      }
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const reply = await invoke<FeedReply>('sim_feed', { food: chosen });
        setPet(reply.snapshot);
        setFeedNote(reply.message);
        if (reply.accepted) recordSpecies(species);
        void refreshEconomy();
      } catch (cause) {
        setFeedNote(typeof cause === 'string' ? cause : '投喂失败，内核未响应');
      }
    },
    [tauri, species, recordSpecies, refreshEconomy],
  );

  const handleFeedPrepared = useCallback(
    async (recipeKey: string) => {
      setEatUntil(Date.now() + EAT_MS);
      if (!tauri) {
        setFeedNote('浏览器预览未连接内核，请在 Tauri 窗口内投喂');
        return;
      }
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const reply = await invoke<FeedReply>('sim_feed_prepared', { recipe: recipeKey });
        setPet(reply.snapshot);
        setFeedNote(reply.message);
        recordSpecies(species);
        void refreshEconomy();
      } catch (cause) {
        setFeedNote(typeof cause === 'string' ? cause : '投喂失败，内核未响应');
      }
    },
    [tauri, species, recordSpecies, refreshEconomy],
  );

  const handleSave = useCallback(async () => {
    if (!tauri) {
      setSaveNote('浏览器预览未连接内核，无法存档');
      return;
    }
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<{ saved: boolean; updatedAt: number; path: string }>('sim_save');
      setSaveInfo({
        exists: reply.saved,
        updatedAt: reply.updatedAt,
        path: reply.path,
        schemaVersion: saveInfo?.schemaVersion ?? 2,
      });
      setSaveNote(`已存档 · ${formatTime(reply.updatedAt)}`);
    } catch (cause) {
      setSaveNote(typeof cause === 'string' ? cause : '存档失败');
    }
  }, [tauri, saveInfo]);

  const handleLoad = useCallback(async () => {
    if (!tauri) {
      setSaveNote('浏览器预览未连接内核，无法读档');
      return;
    }
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<LoadReply>('sim_load');
      if (!reply.loaded || !reply.snapshot) {
        setSaveNote('暂无存档，先点“存档”');
        return;
      }
      setPet(reply.snapshot);
      if (reply.economy) setEcon(reply.economy);
      setSaveInfo({
        exists: true,
        updatedAt: reply.updatedAt ?? null,
        path: reply.path ?? saveInfo?.path ?? '',
        schemaVersion: saveInfo?.schemaVersion ?? 2,
      });
      setSaveNote(`已读档 · ${formatTime(reply.updatedAt)}`);
      setFeedNote('读档完成，状态已恢复');
      void refreshEconomy();
    } catch (cause) {
      setSaveNote(typeof cause === 'string' ? cause : '读档失败');
    }
  }, [tauri, saveInfo, refreshEconomy]);

  // 自动存档：每 60 秒静默写一次，避免意外退出丢进度。
  useEffect(() => {
    if (!tauri) return;
    const timer = window.setInterval(() => {
      void import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke<{ saved: boolean; updatedAt: number; path: string }>('sim_save'))
        .then((reply) =>
          setSaveInfo((prev) => ({
            exists: true,
            updatedAt: reply.updatedAt,
            path: reply.path,
            schemaVersion: prev?.schemaVersion ?? 1,
          })),
        )
        .catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [tauri]);

  // 进入经营页或龟状态变化时刷新行情与估价。
  useEffect(() => {
    if (view !== 'market') return;
    void refreshEconomy();
  }, [view, pet.ageMinutes, pet.growth, pet.health, refreshEconomy]);

  const runEconomy = useCallback(
    async (command: string, args: Record<string, unknown>) => {
      if (!tauri) {
        setEconNote('浏览器预览未连接内核，请在 Tauri 窗口内操作');
        return;
      }
      setBusy(true);
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const reply = await invoke<EconomyReply>(command, args);
        if (reply.snapshot) setPet(reply.snapshot);
        setEconNote(reply.receipt?.message ?? reply.message ?? '完成');
      } catch (cause) {
        setEconNote(typeof cause === 'string' ? cause : '操作失败，内核未响应');
      } finally {
        setBusy(false);
        void refreshEconomy();
      }
    },
    [tauri, refreshEconomy],
  );

  const handleBuy = useCallback(
    (key: string, qty: number) => void runEconomy('sim_buy', { ingredient: key, qty }),
    [runEconomy],
  );

  const handleCraft = useCallback(
    (key: string) => void runEconomy('sim_craft', { recipe: key }),
    [runEconomy],
  );

  const handleUpgradeFreezer = useCallback(
    () => void runEconomy('sim_upgrade_freezer', {}),
    [runEconomy],
  );

  const handleSell = useCallback(
    () =>
      void runEconomy('sim_sell', {
        species,
        seed: safeSeed,
        speciesValue: selectedSpecies.baseValue,
        tradePolicy: selectedSpecies.tradePolicy,
        iucn: selectedSpecies.iucn,
      }),
    [runEconomy, species, safeSeed, selectedSpecies],
  );

  const handleAdopt = useCallback(
    () =>
      void runEconomy('sim_adopt', {
        species,
        speciesValue: selectedSpecies.baseValue,
        iucn: selectedSpecies.iucn,
        tradePolicy: selectedSpecies.tradePolicy,
      }),
    [runEconomy, selectedSpecies, species],
  );

  async function handlePreview() {
    setError('');
    setPreview(null);

    const parsed = Number(seed);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      setError('种子需为非负整数');
      return;
    }
    if (!tauri) {
      setError('浏览器预览未连接内核，请运行 npm run tauri dev');
      return;
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const result = await invoke<RootPreview>('preview_root_code', {
        species,
        seed: parsed,
      });
      setPreview(result);
    } catch (cause) {
      setError(typeof cause === 'string' ? cause : '根代码生成失败');
    }
  }

  const action = deriveAction(pet, now < eatUntil);
  const adapt = pet.adaptation;
  const hib = pet.hibernation;
  const devices = pet.devices ?? BASE_DEVICES;
  const env = pet.environment ?? BASE_ENV;
  const decorated = new Set((pet.decor ?? []).map((item) => item.key));

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <h1>TurtleSim · 龟纪</h1>
            <p>P5 保护线 · 40 种龟类演化图谱 · 现实养龟手账</p>
          </div>
        </div>

        <nav className="tabs" aria-label="主视图">
          <button
            type="button"
            className={view === 'terrarium' ? 'tab active' : 'tab'}
            onClick={() => setView('terrarium')}
          >
            生态箱
          </button>
          <button
            type="button"
            className={view === 'market' ? 'tab active' : 'tab'}
            onClick={() => setView('market')}
          >
            经营
          </button>
          <button
            type="button"
            className={view === 'genetics' ? 'tab active' : 'tab'}
            onClick={() => setView('genetics')}
          >
            基因
          </button>
          <button
            type="button"
            className={view === 'codex' ? 'tab active' : 'tab'}
            onClick={() => setView('codex')}
          >
            物种图鉴
          </button>
          <button
            type="button"
            className={view === 'evolution' ? 'tab active' : 'tab'}
            onClick={() => setView('evolution')}
          >
            演化图谱
          </button>
          <button
            type="button"
            className={view === 'journal' ? 'tab active' : 'tab'}
            onClick={() => setView('journal')}
          >
            现实手账
          </button>
          <button
            type="button"
            className={view === 'protection' ? 'tab active' : 'tab'}
            onClick={() => setView('protection')}
          >
            保护
          </button>
        </nav>

        <div className="topbar-meta">
          <span className="chip chip-coin">金币 {formatCoins(pet.cash ?? 0)}</span>
          <span className="chip">口碑 {(pet.reputation ?? 0).toFixed(1)}</span>
          <span className="chip">第 {pet.day ?? 0} 天</span>
          <span className={`chip chip-conn ${tauri ? 'chip-ok' : ''}`}>
            {tauri ? 'Tauri 已连接' : '浏览器预览'}
          </span>
          <span className="chip chip-version">{coreVersion}</span>
          <label className="quality">
            画质
            <select value={quality} onChange={(event) => setQuality(event.target.value as Quality)}>
              <option value="high">高</option>
              <option value="medium">中</option>
              <option value="low">低</option>
            </select>
          </label>
        </div>
      </header>

      {view === 'market' ? (
        <main className="layout codex-layout">
          <Market
            econ={econ}
            appraisal={appraisal}
            speciesName={selectedSpecies.names.zh}
            keeper={keeper}
            licenseGate={licenseGate(selectedSpecies.iucn, selectedSpecies.tradePolicy)}
            busy={busy}
            note={econNote}
            onBuy={handleBuy}
            onCraft={handleCraft}
            onUpgrade={handleUpgradeFreezer}
            onSell={handleSell}
            onAdopt={handleAdopt}
          />
        </main>
      ) : view === 'genetics' ? (
        <main className="layout codex-layout">
          <Genetics
            tauri={tauri}
            species={species}
            seed={seed}
            currentCode={preview?.code ?? ''}
            onSpeciesChange={setSpecies}
            onSeedChange={setSeed}
            onOpenTerrarium={(nextSpecies, nextSeed) => {
              setSpecies(nextSpecies);
              setSeed(nextSeed);
              setView('terrarium');
            }}
          />
        </main>
      ) : view === 'codex' ? (
        <main className="layout codex-layout">
          <Codex
            selected={species}
            discovered={discovered}
            onSelect={(code) => {
              setSpecies(code);
              recordSpecies(code);
              setView('terrarium');
            }}
          />
        </main>
      ) : view === 'evolution' ? (
        <main className="layout codex-layout">
          <Evolution
            onOpenSpecies={(code) => {
              setSpecies(code);
              recordSpecies(code);
              setView('terrarium');
            }}
          />
        </main>
      ) : view === 'journal' ? (
        <main className="layout codex-layout">
          <RealJournal tauri={tauri} />
        </main>
      ) : view === 'protection' ? (
        <main className="layout codex-layout">
          <Protection tauri={tauri} onKeeperChange={setKeeper} />
        </main>
      ) : (
        <main className="layout">
          <section className="stage" aria-label="3D 生态箱">
            <TerrariumScene
              quality={quality}
              onPerf={setPerf}
              onFeed={() => void handleFeed()}
              species={species}
              action={action}
              kit={kit}
              petVisible={pet.hasPet !== false}
              genome={genomeLook}
              focus={focus}
              decor={pet.decor ?? []}
              growth={pet.growth}
              health={pet.health}
              modelStyle={modelStyle}
            />

            <div className="kit-switch" aria-label="生态箱套件">
              {KITS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={kit === item.key ? 'active' : ''}
                  onClick={() => void changeKit(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="tank-bar" aria-label="生态箱切换">
              {tanks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={item.id === pet.tankId ? 'active' : ''}
                  title={`${item.species} · 适配 ${item.adaptation.toFixed(0)}`}
                  onClick={() => void switchTank(item.id)}
                >
                  {item.name}
                </button>
              ))}
              <button type="button" className="tank-new" onClick={() => void createTank()}>
                + 新建
              </button>
            </div>

            <div className="focus-switch" aria-label="镜头">
              <button
                type="button"
                className={focus === 'wide' ? 'active' : ''}
                onClick={() => setFocus('wide')}
              >
                全景
              </button>
              <button
                type="button"
                className={focus === 'closeup' ? 'active' : ''}
                onClick={() => setFocus('closeup')}
              >
                特写
              </button>
            </div>

            <div className="perf-hud">
              <div>
                <span>FPS</span>
                <strong>{perf.fps}</strong>
              </div>
              <div>
                <span>Draw</span>
                <strong>{perf.drawCalls}</strong>
              </div>
              <div>
                <span>三角面</span>
                <strong>{perf.triangles.toLocaleString('zh-CN')}</strong>
              </div>
            </div>

            <div className="stage-tip">
              点击龟投喂库存食材 · 当前动作：{ACTION_LABELS[action]} · 固机位 + 环绕 + 特写
            </div>
          </section>

          <aside className="panel">
            <article className="card">
              <h2>照料面板</h2>
              <p className="muted">
                {selectedSpecies.names.zh} · {pet.status} · 环境{pet.envOk ? '舒适' : '异常'}
              </p>

              <div className="stats">
                <StatBar label="饱食度" value={pet.hunger} tone="hunger" />
                <StatBar label="健康" value={pet.health} tone="health" />
                <StatBar label="成长" value={pet.growth} tone="growth" />
                <StatBar label="应激" value={pet.stress} tone="stress" />
              </div>

              <p className="pet-meta">
                体重 {pet.weightG.toFixed(1)} g · 龟龄 {(pet.ageMinutes / 1440).toFixed(1)} 天 · 寿命{' '}
                {selectedSpecies.lifespanYears[0]}–{selectedSpecies.lifespanYears[1]} 年
              </p>
              <p className="pet-meta">{gameClock(pet.day ?? 0)} · 动作 {ACTION_LABELS[action]}</p>

              {pet.hasPet === false ? (
                <div className="empty-tank">
                  <p>生态箱空置，先出售或引进一只幼体才能继续投喂。</p>
                  <button type="button" onClick={() => setView('market')}>
                    去经营页
                  </button>
                </div>
              ) : (
                <>
                  <div className="food-row">
                    {FOODS.map((item) => {
                      const owned = econ?.stock[item.key] ?? 0;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          className={food === item.key ? 'food active' : 'food'}
                          onClick={() => {
                            setFood(item.key);
                            void handleFeed(item.key);
                          }}
                        >
                          {item.label}
                          <em>×{owned}</em>
                        </button>
                      );
                    })}
                  </div>

                  {econ && econ.pantry.some((item) => item.count > 0) ? (
                    <div className="prepared-row">
                      {econ.pantry
                        .filter((item) => item.count > 0)
                        .map((item) => (
                          <button
                            key={item.key}
                            type="button"
                            className="prepared"
                            onClick={() => void handleFeedPrepared(item.key)}
                          >
                            喂{item.label} ×{item.count}
                          </button>
                        ))}
                    </div>
                  ) : (
                    <p className="muted small">成品架为空，可在经营页加工营养更高的饲料。</p>
                  )}
                </>
              )}

              {feedNote ? <p className="note">{feedNote}</p> : null}

              <div className="save-row">
                <button type="button" className="ghost" onClick={() => void handleSave()}>
                  存档
                </button>
                <button type="button" className="ghost" onClick={() => void handleLoad()}>
                  读档
                </button>
              </div>

              <p className="save-meta" title={saveInfo?.path ?? ''}>
                上次存档：{formatTime(saveInfo?.updatedAt)} · schema v{saveInfo?.schemaVersion ?? 2} ·
                自动存档 60s
              </p>
              {saveNote ? <p className="note">{saveNote}</p> : null}
            </article>

            <article className="card model-style-card">
              <h2>造型风格</h2>
              <p className="muted small">10 套建模全部可选，随时切换，不影响成长、健康与存档。</p>
              <div className="model-style-grid">
                {MODEL_STYLES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    title={item.note}
                    className={`model-style ${modelStyle === item.id ? 'active' : ''}`}
                    onClick={() => setModelStyle(item.id)}
                  >
                    <span>{item.no}</span>
                    <strong>{item.name}</strong>
                  </button>
                ))}
              </div>
              <p className="muted small">
                当前：{MODEL_STYLES.find((item) => item.id === modelStyle)?.note}
              </p>
            </article>

            <article className="card keeper-card">
              <h2>饲养员 · 每日科普</h2>
              <p className="pet-meta">
                执照 Lv.{keeper?.licenseLevel ?? 0} · 经验 {keeper?.xp ?? 0} ·{' '}
                {keeper?.xpLevel.title ?? '新手'}
              </p>
              <div className="daily-tip">
                <span>今日科普</span>
                <p>{keeper?.daily.tip ?? '连接内核后每天更新一条养龟知识。'}</p>
              </div>
              <button type="button" className="ghost" onClick={() => setView('protection')}>
                去考执照 / 看保护线
              </button>
            </article>

            <article className="card">
              <h2>环境与适配</h2>
              <div className="adapt-head">
                <span>{selectedSpecies.names.zh}</span>
                <strong>{adapt ? adapt.total.toFixed(0) : '—'}</strong>
                <em>{adapt?.label ?? '未连接'}</em>
              </div>
              <div className="bar adapt-bar">
                <div
                  className="bar-fill"
                  style={{ width: `${Math.min(100, adapt?.total ?? 0)}%` }}
                />
              </div>
              <p className="muted small">{adapt?.advice ?? '连接内核后显示适配建议'}</p>

              <EnvSlider
                label="晒点温度"
                value={env.hotC}
                min={16}
                max={42}
                step={0.5}
                unit="℃"
                onChange={(value) => void setEnvironment({ hotC: value })}
              />
              <EnvSlider
                label="冷区温度"
                value={env.coolC}
                min={10}
                max={34}
                step={0.5}
                unit="℃"
                onChange={(value) => void setEnvironment({ coolC: value })}
              />
              <EnvSlider
                label="湿度"
                value={env.humidity}
                min={10}
                max={100}
                step={1}
                unit="%"
                onChange={(value) => void setEnvironment({ humidity: value })}
              />
              <EnvSlider
                label="UVB"
                value={env.uvb}
                min={0}
                max={8}
                step={0.1}
                unit=""
                onChange={(value) => void setEnvironment({ uvb: value })}
              />

              <div className="adapt-dims">
                温度 {adapt?.temp?.toFixed(0) ?? '—'} · 湿度 {adapt?.humidity?.toFixed(0) ?? '—'}{' '}
                · UVB {adapt?.uvb?.toFixed(0) ?? '—'} · 水质 {adapt?.filtration?.toFixed(0) ?? '—'}
              </div>

              <div className="device-grid">
                {DEVICES.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="device"
                    onClick={() => void cycleDevice(item.key)}
                  >
                    {item.label}
                    <em>{DEVICE_LEVELS[devices[item.key]] ?? '关'}</em>
                  </button>
                ))}
              </div>

              <div className="env-actions">
                <button
                  type="button"
                  onClick={() => void toggleHibernate()}
                  disabled={!hib?.supported}
                >
                  {hib?.active ? '结束冬眠' : '进入冬眠'}
                </button>
                <button type="button" className="ghost" onClick={() => void runOffline()}>
                  离线结算 30 天
                </button>
              </div>

              {hib?.active ? (
                <p className="note warn">
                  冬眠深度 {hib.progress.toFixed(0)}% · 苏醒风险 {hib.wakeRisk.toFixed(0)}%
                </p>
              ) : null}
              {envNote ? <p className="note">{envNote}</p> : null}
              {offlineNote ? <p className="note">{offlineNote}</p> : null}
            </article>

            <article className="card">
              <h2>装饰摆放</h2>
              <p className="muted small">点击摆放或收起，布局随当前箱位写入存档。</p>
              <div className="decor-row">
                {Object.entries(DECOR_SPOTS).map(([key, spot]) => (
                  <button
                    key={key}
                    type="button"
                    className={decorated.has(key) ? 'active' : ''}
                    onClick={() => void toggleDecor(key)}
                  >
                    {spot.label}
                  </button>
                ))}
              </div>
              <div className="save-row">
                <button type="button" className="ghost" onClick={() => void clearDecor()}>
                  清空装饰
                </button>
              </div>
              {decorNote ? <p className="note">{decorNote}</p> : null}
            </article>

            <article className="card">
              <h2>根代码预览</h2>
              <p className="muted">由 Rust 内核确定性推导；同一根代码必得同一只龟。</p>

              <label className="field">
                物种
                <select value={species} onChange={(event) => setSpecies(event.target.value)}>
                  {SPECIES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.names.zh}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                种子
                <input
                  value={seed}
                  inputMode="numeric"
                  onChange={(event) => setSeed(event.target.value)}
                />
              </label>

              <button type="button" onClick={handlePreview}>
                生成根代码
              </button>

              {error ? <p className="error">{error}</p> : null}

              {preview ? (
                <div className="preview">
                  <code>{preview.code}</code>
                  <ul>
                    <li>纹样：{patternLabel(preview.pattern)}</li>
                    <li>
                      色相 / 饱和 / 明度：{preview.hue} / {preview.saturation} /{' '}
                      {preview.lightness}
                    </li>
                    <li>
                      错甲：{preview.extraScute ? '是' : '否'} · 白化：
                      {preview.albino ? '是' : '否'}
                    </li>
                    <li>
                      体型系数：{preview.sizeFactor} · 生长纹：{preview.growthRing}
                    </li>
                    <li>
                      壳圆度：{(preview.shellRoundness ?? 0).toFixed(2)} · 甲缝：
                      {(preview.seamAlignment ?? 0).toFixed(2)}
                    </li>
                    <li>
                      稀有度：{preview.rarityLabel} · 品相：{preview.quality.toFixed(1)}
                    </li>
                  </ul>
                </div>
              ) : null}
            </article>

            <article className="card">
              <h2>P4 生态箱深度</h2>
              <ul className="checklist">
                <li className="done">10 物种环境偏好与适配评分</li>
                <li className="done">加热 / 雾化 / UVB / 过滤四档设备</li>
                <li className="done">离线 30 天结算与在线 tick 对齐</li>
                <li className="done">低温冬眠与苏醒风险提示</li>
                <li className="done">多箱切换、装饰布局与六套场景</li>
              </ul>
              <p className="save-meta">
                当前箱位 {tanks.find((item) => item.id === pet.tankId)?.name ?? '1 号缸'} · 套件{' '}
                {KITS.find((item) => item.key === kit)?.label ?? '水龟缸'}
              </p>
              <button type="button" onClick={() => void createTank()}>
                新建生态箱
              </button>
            </article>
          </aside>
        </main>
      )}
    </div>
  );
}

const ACTION_LABELS: Record<TurtleAction, string> = {
  idle: '待机',
  eat: '进食',
  walk: '巡游',
  bask: '晒背',
};

function StatBar({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'hunger' | 'health' | 'growth' | 'stress';
}) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <div className={`stat stat-${tone}`}>
      <div className="stat-head">
        <span>{label}</span>
        <strong>{value.toFixed(1)}</strong>
      </div>
      <div className="bar">
        <div className="bar-fill" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

function EnvSlider({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="env-slider">
      <span>
        {label}
        <strong>
          {value.toFixed(step < 1 ? 1 : 0)}
          {unit}
        </strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}
