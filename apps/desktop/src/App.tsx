import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SPECIES } from './data/species';
import { formatCoins, type Appraisal, type EconomyView } from './lib/economy';
import { type Quality } from './lib/quality';
import { Codex } from './screens/Codex';
import { Genetics } from './screens/Genetics';
import { Market } from './screens/Market';
import {
  TerrariumScene,
  type CameraFocus,
  type GenomeLook,
  type TerrariumKit,
  type TurtleAction,
} from './scene/TerrariumScene';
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
  quality: number;
  rarity: string;
  rarityLabel: string;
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

type FoodKey = 'leafy' | 'insect' | 'pellet';

const FOODS: { key: FoodKey; label: string }[] = [
  { key: 'leafy', label: '菜叶' },
  { key: 'insect', label: '昆虫' },
  { key: 'pellet', label: '龟粮' },
];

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
};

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

  const [view, setView] = useState<'terrarium' | 'market' | 'genetics' | 'codex'>('terrarium');
  const [kit, setKit] = useState<TerrariumKit>('aquatic');
  const [focus, setFocus] = useState<CameraFocus>('wide');
  const [perf, setPerf] = useState<PerfStats>({ fps: 0, drawCalls: 0, triangles: 0 });
  const [quality, setQuality] = useState<Quality>('high');
  const [coreVersion, setCoreVersion] = useState(tauri ? '连接中…' : '浏览器预览');
  const [species, setSpecies] = useState(SPECIES[0].code);
  const [seed, setSeed] = useState('20261126');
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
        }),
      ]);
      setEcon(economy);
      setAppraisal(quote);
    } catch {
      // 内核未响应时保持上一份数据
    }
  }, [tauri, species, safeSeed, selectedSpecies]);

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
      }),
    [runEconomy, species, safeSeed, selectedSpecies],
  );

  const handleAdopt = useCallback(
    () => void runEconomy('sim_adopt', { speciesValue: selectedSpecies.baseValue }),
    [runEconomy, selectedSpecies],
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

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <h1>TurtleSim · 龟纪</h1>
            <p>P3 基因与品相 · 孵化 / 鉴定 / 根代码交易</p>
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
        </nav>

        <div className="topbar-meta">
          <span className="chip chip-coin">金币 {formatCoins(pet.cash ?? 0)}</span>
          <span className="chip">口碑 {(pet.reputation ?? 0).toFixed(1)}</span>
          <span className="chip">第 {pet.day ?? 0} 天</span>
          <span className={`chip ${tauri ? 'chip-ok' : ''}`}>
            {tauri ? 'Tauri 已连接' : '浏览器预览'}
          </span>
          <span className="chip">{coreVersion}</span>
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
            />

            <div className="kit-switch" aria-label="生态箱套件">
              <button
                type="button"
                className={kit === 'aquatic' ? 'active' : ''}
                onClick={() => setKit('aquatic')}
              >
                水龟缸
              </button>
              <button
                type="button"
                className={kit === 'rainforest' ? 'active' : ''}
                onClick={() => setKit('rainforest')}
              >
                雨林缸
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
                体重 {pet.weightG.toFixed(1)} g · 龟龄 {pet.ageMinutes} 分钟 · 动作{' '}
                {ACTION_LABELS[action]}
              </p>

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
                      稀有度：{preview.rarityLabel} · 品相：{preview.quality.toFixed(1)}
                    </li>
                  </ul>
                </div>
              ) : null}
            </article>

            <article className="card">
              <h2>P3 基因与品相</h2>
              <ul className="checklist">
                <li className="done">根代码决定全部外观基因</li>
                <li className="done">孵化温控 TSD（26–33℃）</li>
                <li className="done">品相评分与五档稀有度鉴定</li>
                <li className="done">白化 / 错甲 / 四种纹样接入 3D</li>
                <li className="done">本地根代码校验与收藏</li>
              </ul>
              <p className="save-meta">
                当前物种 {selectedSpecies.names.zh} · 根代码 {preview?.code ?? '推导中…'}
              </p>
              <button type="button" onClick={() => setView('genetics')}>
                去基因页孵化与鉴定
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
