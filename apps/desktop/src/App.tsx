import { useCallback, useEffect, useRef, useState } from 'react';
import { SPECIES } from './data/species';
import { type Quality } from './lib/quality';
import { Codex } from './screens/Codex';
import { TerrariumScene, type TurtleAction } from './scene/TerrariumScene';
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
}

interface FeedReply {
  accepted: boolean;
  message: string;
  snapshot: PetView;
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
}

type FoodKey = 'leafy' | 'insect' | 'pellet';

const FOODS: { key: FoodKey; label: string }[] = [
  { key: 'leafy', label: '菜叶' },
  { key: 'insect', label: '昆虫' },
  { key: 'pellet', label: '龟粮' },
];

const FALLBACK_PET: PetView = {
  hunger: 70,
  health: 96,
  growth: 12,
  stress: 8,
  weightG: 180,
  ageMinutes: 0,
  envOk: true,
  status: '浏览器预览：静态示意值',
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

  const [view, setView] = useState<'terrarium' | 'codex'>('terrarium');
  const [perf, setPerf] = useState<PerfStats>({ fps: 0, drawCalls: 0, triangles: 0 });
  const [quality, setQuality] = useState<Quality>('high');
  const [coreVersion, setCoreVersion] = useState(tauri ? '连接中…' : '浏览器预览');
  const [species, setSpecies] = useState(SPECIES[0].code);
  const [seed, setSeed] = useState('20261126');
  const [preview, setPreview] = useState<RootPreview | null>(null);
  const [error, setError] = useState('');

  const [pet, setPet] = useState<PetView>(FALLBACK_PET);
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
      } catch {
        setFeedNote('投喂失败，内核未响应');
      }
    },
    [tauri, species, recordSpecies],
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
        schemaVersion: saveInfo?.schemaVersion ?? 1,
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
      setSaveInfo({
        exists: true,
        updatedAt: reply.updatedAt ?? null,
        path: reply.path ?? saveInfo?.path ?? '',
        schemaVersion: saveInfo?.schemaVersion ?? 1,
      });
      setSaveNote(`已读档 · ${formatTime(reply.updatedAt)}`);
      setFeedNote('读档完成，状态已恢复');
    } catch (cause) {
      setSaveNote(typeof cause === 'string' ? cause : '读档失败');
    }
  }, [tauri, saveInfo]);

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
            <p>P1 喂养闭环 · 真 3D 生态箱与确定性内核</p>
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
            className={view === 'codex' ? 'tab active' : 'tab'}
            onClick={() => setView('codex')}
          >
            物种图鉴
          </button>
        </nav>

        <div className="topbar-meta">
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

      {view === 'codex' ? (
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
            />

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
              点击龟即可投喂 · 当前动作：{ACTION_LABELS[action]} · 固定机位 + 环绕 + 特写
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

              <div className="food-row">
                {FOODS.map((item) => (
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
                  </button>
                ))}
              </div>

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
                上次存档：{formatTime(saveInfo?.updatedAt)} · schema v{saveInfo?.schemaVersion ?? 1} ·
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
                  </ul>
                </div>
              ) : null}
            </article>

            <article className="card">
              <h2>P1 进度</h2>
              <ul className="checklist">
                <li className="done">内核 feed / tick / 快照</li>
                <li className="done">Tauri 命令层 sim_feed / sim_tick</li>
                <li className="done">SQLite 存档 / 读档 + 迁移</li>
                <li className="done">物种图鉴首屏</li>
                <li>3D 进食 / 巡游 / 晒背动画验收</li>
              </ul>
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
