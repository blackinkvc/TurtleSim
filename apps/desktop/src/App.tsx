import { useEffect, useState } from 'react';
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

const PATTERN_LABELS: Record<string, string> = {
  concentric: '同心纹',
  radial: '放射纹',
  marbled: '大理石纹',
  reticulated: '网纹',
};

function patternLabel(pattern: string): string {
  return PATTERN_LABELS[pattern] ?? pattern;
}

export default function App() {
  const tauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

  const [perf, setPerf] = useState<PerfStats>({ fps: 0, drawCalls: 0, triangles: 0 });
  const [quality, setQuality] = useState<Quality>('high');
  const [coreVersion, setCoreVersion] = useState(tauri ? '连接中…' : '浏览器预览');
  const [species, setSpecies] = useState(SPECIES[0].code);
  const [seed, setSeed] = useState('20261126');
  const [preview, setPreview] = useState<RootPreview | null>(null);
  const [error, setError] = useState('');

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
            <p>P0 骨架 · 真 3D 场景与确定性内核</p>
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
          <TerrariumScene quality={quality} onPerf={setPerf} />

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
            占位几何体 · 固定机位 + 环绕 + 特写 · Blender 资产就绪后替换
          </div>
        </section>

        <aside className="panel">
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
            <h2>P0 检查项</h2>
            <ul className="checklist">
              <li className="done">Tauri 2 + React + TS 骨架</li>
              <li className="done">sim-core 根代码 / 基因组</li>
              <li className="done">three.js 主场景 + 性能探针</li>
              <li>Blender 真实 GLB（工具未安装）</li>
              <li>ComfyUI 生图（工具未发现）</li>
            </ul>
          </article>
        </aside>
      </main>
    </div>
  );
}
