import { useCallback, useEffect, useRef, useState } from 'react';
import { SPECIES } from './data/species';
import { type Quality } from './lib/quality';
import { TerrariumScene } from './scene/TerrariumScene';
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

const TICK_SECONDS = 5;

export default function App() {
  const tauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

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
  const foodRef = useRef<FoodKey>(food);
  foodRef.current = food;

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

  const handleFeed = useCallback(
    async (kind?: FoodKey) => {
      const chosen = kind ?? foodRef.current;
      if (!tauri) {
        setFeedNote('浏览器预览未连接内核，请在 Tauri 窗口内投喂');
        return;
      }
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const reply = await invoke<FeedReply>('sim_feed', { food: chosen });
        setPet(reply.snapshot);
        setFeedNote(reply.message);
      } catch {
        setFeedNote('投喂失败，内核未响应');
      }
    },
    [tauri],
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

      <main className="layout">
        <section className="stage" aria-label="3D 生态箱">
          <TerrariumScene quality={quality} onPerf={setPerf} onFeed={() => void handleFeed()} />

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
            点击龟即可投喂 · 固定机位 + 环绕 + 特写 · Blender 资产就绪后替换占位几何
          </div>
        </section>

        <aside className="panel">
          <article className="card">
            <h2>照料面板</h2>
            <p className="muted">
              {pet.status} · 环境{pet.envOk ? '舒适' : '异常'}
            </p>

            <div className="stats">
              <StatBar label="饱食度" value={pet.hunger} tone="hunger" />
              <StatBar label="健康" value={pet.health} tone="health" />
              <StatBar label="成长" value={pet.growth} tone="growth" />
              <StatBar label="应激" value={pet.stress} tone="stress" />
            </div>

            <p className="pet-meta">
              体重 {pet.weightG.toFixed(1)} g · 龟龄 {pet.ageMinutes} 分钟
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
                    色相 / 饱和 / 明度：{preview.hue} / {preview.saturation} / {preview.lightness}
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
            <h2>首批物种</h2>
            <ul className="species-list">
              {SPECIES.map((item) => (
                <li key={item.code}>
                  <div>
                    <strong>{item.names.zh}</strong>
                    <span className="latin">{item.names.latin}</span>
                  </div>
                  <div className="species-meta">
                    <span className="tag">{item.iucn}</span>
                    <span>难度 {item.careDifficulty}/5</span>
                    <span>
                      {item.adultSizeCm[0]}–{item.adultSizeCm[1]} cm
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </article>

          <article className="card">
            <h2>P1 进度</h2>
            <ul className="checklist">
              <li className="done">内核 feed / tick / 快照</li>
              <li className="done">Tauri 命令层 sim_feed / sim_tick</li>
              <li className="done">状态条 + 点击投喂</li>
              <li>SQLite 存档 / 读档</li>
              <li>3D 待机 / 进食动画</li>
            </ul>
          </article>
        </aside>
      </main>
    </div>
  );
}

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
