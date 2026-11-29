import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { SPECIES, findSpecies } from '../data/species';
import {
  INCUBATION_BOUNDS,
  PATTERN_LABELS,
  RARITY_LABELS,
  SEX_LABELS,
  femaleProbability,
  formatQuality,
  qualityTotal,
  type CollectionRow,
  type HatchQuality,
  type HatchRecord,
  type InspectLevelKey,
  type InspectionReport,
} from '../lib/genetics';

interface GeneticsProps {
  tauri: boolean;
  species: string;
  seed: string;
  currentCode: string;
  onSpeciesChange: (code: string) => void;
  onSeedChange: (value: string) => void;
  onOpenTerrarium: (species: string, seed: string) => void;
}

const DEMO_HATCH: HatchRecord = {
  id: 1,
  code: 'TS1-8K3M2-Q7XZP-4VBN9-W6RTY',
  species: 'mauremys_reevesii',
  seed: '20261126',
  sex: 'female',
  sexLabel: '雌',
  femaleChance: 0.71,
  sizeFactor: 1.03,
  quality: {
    total: 84.6,
    pattern: 88.2,
    body: 92.5,
    roundness: 86.0,
    seam: 74.0,
    health: 94.0,
    lineage: 55.0,
    rare: 70.0,
  },
  rarity: 'precious',
  rarityLabel: '珍稀',
  tempC: 30.4,
  days: 58,
  humidity: 82,
  note: '温湿度接近理想，幼体状态极佳',
  source: 'hatch',
  genome: {
    pattern: 'marbled',
    hue: 0.09,
    saturation: 0.54,
    lightness: 0.41,
    extraScute: true,
    albino: false,
    sizeFactor: 1.03,
    growthRing: 0.62,
    shellRoundness: 0.86,
    seamAlignment: 0.74,
  },
  createdAt: 1795689600,
};

const DEMO_REPORT: InspectionReport = {
  code: DEMO_HATCH.code,
  estimate: 82.3,
  low: 74.3,
  high: 90.3,
  margin: 8,
  rarity: 'precious',
  rarityLabel: '珍稀',
  certificate: 'TS1-CERT-5D2E-2A6F31',
  level: 'basic',
  levelLabel: '普通鉴定',
};

const DEMO_RECORDS: CollectionRow[] = [
  {
    id: 3,
    code: DEMO_HATCH.code,
    species: 'mauremys_reevesii',
    sex: 'female',
    quality: 84.6,
    rarity: 'precious',
    source: 'hatch',
    tempC: 30.4,
    days: 58,
    humidity: 82,
    createdAt: 1795689600,
  },
  {
    id: 2,
    code: 'TS1-4ZQ8N-2MW7K-9YBX3-P5RT6',
    species: 'cuora_flavomarginata',
    sex: 'male',
    quality: 71.2,
    rarity: 'rare',
    source: 'hatch',
    tempC: 27.5,
    days: 71,
    humidity: 76,
    createdAt: 1795603200,
  },
  {
    id: 1,
    code: 'TS1-6WQ2P-8NX4M-3KTZ9-V7BY5',
    species: 'trachemys_scripta',
    sex: 'unknown',
    quality: 66.8,
    rarity: 'uncommon',
    source: 'import',
    tempC: 0,
    days: 0,
    humidity: 0,
    createdAt: 1795516800,
  },
];

const QUALITY_PARTS: { key: keyof HatchQuality; label: string }[] = [
  { key: 'pattern', label: '纹样' },
  { key: 'body', label: '体型' },
  { key: 'roundness', label: '壳圆度' },
  { key: 'seam', label: '甲缝' },
  { key: 'health', label: '健康' },
  { key: 'lineage', label: '血统' },
  { key: 'rare', label: '变异' },
];

function speciesName(code: string): string {
  return findSpecies(code).names.zh;
}

function formatDate(seconds: number): string {
  if (!seconds) return '—';
  return new Date(seconds * 1000).toLocaleString('zh-CN', { hour12: false });
}

function warmthColor(temp: number): string {
  const ratio = Math.min(1, Math.max(0, (temp - 26) / 7));
  const hue = 208 - ratio * 188;
  return `hsl(${hue} 68% 56%)`;
}

export function Genetics({
  tauri,
  species,
  seed,
  currentCode,
  onSpeciesChange,
  onSeedChange,
  onOpenTerrarium,
}: GeneticsProps) {
  const [temp, setTemp] = useState(30.4);
  const [days, setDays] = useState(58);
  const [humidity, setHumidity] = useState(80);
  const [busy, setBusy] = useState(false);
  const [hatchNote, setHatchNote] = useState('');
  const [result, setResult] = useState<HatchRecord | null>(tauri ? null : DEMO_HATCH);
  const [records, setRecords] = useState<CollectionRow[]>(tauri ? [] : DEMO_RECORDS);

  const [inspectCode, setInspectCode] = useState(currentCode || (tauri ? '' : DEMO_HATCH.code));
  const [inspectLevel, setInspectLevel] = useState<InspectLevelKey>('basic');
  const [report, setReport] = useState<InspectionReport | null>(tauri ? null : DEMO_REPORT);
  const [inspectNote, setInspectNote] = useState('');

  const [importCode, setImportCode] = useState('');
  const [importNote, setImportNote] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  const lastAutoCode = useRef('');

  useEffect(() => {
    if (currentCode && currentCode !== lastAutoCode.current) {
      lastAutoCode.current = currentCode;
      setInspectCode(currentCode);
    }
  }, [currentCode]);

  const refreshRecords = useCallback(async () => {
    if (!tauri) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<{ records: CollectionRow[] }>('sim_hatches');
      setRecords(reply.records);
    } catch {
      // 内核未响应时保留上一份列表
    }
  }, [tauri]);

  useEffect(() => {
    void refreshRecords();
  }, [refreshRecords]);

  const femaleChance = useMemo(() => femaleProbability(temp), [temp]);

  const handleHatch = useCallback(async () => {
    setHatchNote('');
    if (!tauri) {
      setHatchNote('浏览器预览：孵化需要 Tauri 内核，请运行 npm run tauri dev');
      return;
    }
    const parsed = Number(seed);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      setHatchNote('种子需为非负整数');
      return;
    }

    setBusy(true);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<HatchRecord>('sim_hatch', {
        species,
        seed: parsed,
        tempC: temp,
        days,
        humidity,
      });
      setResult(reply);
      setInspectCode(reply.code);
      setHatchNote(reply.note ?? '出壳成功');
      await refreshRecords();
    } catch (cause) {
      setHatchNote(typeof cause === 'string' ? cause : '孵化失败，内核未响应');
    } finally {
      setBusy(false);
    }
  }, [tauri, species, seed, temp, days, humidity, refreshRecords]);

  const handleInspect = useCallback(async () => {
    setInspectNote('');
    const code = inspectCode.trim();
    if (!code) {
      setInspectNote('请先填入或粘贴根代码');
      return;
    }
    if (!tauri) {
      setInspectNote('浏览器预览：静态示意证书，鉴定需在 Tauri 窗口内运行');
      setReport(DEMO_REPORT);
      return;
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<InspectionReport>('sim_inspect', {
        code,
        level: inspectLevel,
        health: 90,
        lineage: 55,
      });
      setReport(reply);
      setInspectNote(`已出具 ${reply.levelLabel}，误差 ±${reply.margin}`);
    } catch (cause) {
      setInspectNote(typeof cause === 'string' ? cause : '鉴定失败，请检查根代码');
    }
  }, [inspectCode, inspectLevel, tauri]);

  const handleImport = useCallback(async () => {
    setImportNote('');
    const code = importCode.trim();
    if (!code) {
      setImportNote('请粘贴根代码');
      return;
    }
    if (!tauri) {
      setImportNote('浏览器预览：校验与收藏需要 Tauri 内核');
      return;
    }

    setImportBusy(true);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<{ code: string; rarityLabel: string; quality: number }>(
        'sim_collect',
        { code, species },
      );
      setImportNote(
        `校验通过，已收藏：${reply.rarityLabel} · 品相 ${formatQuality(reply.quality)}`,
      );
      setImportCode('');
      await refreshRecords();
    } catch (cause) {
      setImportNote(typeof cause === 'string' ? cause : '校验失败，根代码与所选物种可能不匹配');
    } finally {
      setImportBusy(false);
    }
  }, [importCode, species, tauri, refreshRecords]);

  const openRecord = useCallback(
    async (row: CollectionRow) => {
      if (!tauri) {
        setImportNote('浏览器预览无法解码根代码，请在 Tauri 窗口内查看');
        return;
      }
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const decoded = await invoke<{ seed: string }>('sim_decode_code', { code: row.code });
        onOpenTerrarium(row.species, decoded.seed);
      } catch {
        setImportNote('无法解码这条根代码');
      }
    },
    [tauri, onOpenTerrarium],
  );

  const rerollSeed = useCallback(() => {
    onSeedChange(String(Math.floor(Math.random() * 1_000_000_000)));
  }, [onSeedChange]);

  const copyCode = useCallback((code: string) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code).catch(() => undefined);
      return;
    }
    // 安卓 WebView 可能没有剪贴板 API，退回隐藏文本框复制
    const field = document.createElement('textarea');
    field.value = code;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    document.execCommand('copy');
    field.remove();
  }, []);

  return (
    <section className="genetics" aria-label="基因与品相">
      <header className="market-head">
        <div>
          <h2>基因 · 孵化与品相</h2>
          <p className="muted">
            根代码决定全部外观基因；温湿度只影响性别、体型与幼体状态。同一根代码在任何机器上都长出同一只龟。
          </p>
        </div>
        <div className="market-pills">
          <span className="pill">TSD 温控性别</span>
          <span className="pill">品相评分</span>
          <span className="pill">根代码交易</span>
        </div>
      </header>

      <div className="genetics-grid">
        <article className="card hatch-card">
          <h3>孵化箱</h3>
          <p className="muted">
            温控遵循 TSD 1a：≤27℃ 偏雄，≥31℃ 偏雌，29℃ 为 50%。温度与天数也会影响幼体健康与品相。
          </p>

          <div className="incubator">
            <div
              className="incubator-visual"
              style={{ '--warm': warmthColor(temp) } as CSSProperties}
            >
              <div className="lamp-cone" />
              <div className="egg egg-a" />
              <div className="egg egg-b" />
              <div className="egg egg-c" />
              <div className="vermiculite" />
              <span className="incubator-temp">{temp.toFixed(1)}℃</span>
              <span className="incubator-sex">雌性 {(femaleChance * 100).toFixed(0)}%</span>
            </div>

            <div className="incubator-controls">
              <label className="field">
                物种
                <select value={species} onChange={(event) => onSpeciesChange(event.target.value)}>
                  {SPECIES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.names.zh}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                蛋的种子
                <div className="seed-row">
                  <input
                    value={seed}
                    inputMode="numeric"
                    onChange={(event) => onSeedChange(event.target.value)}
                  />
                  <button type="button" className="ghost" onClick={rerollSeed}>
                    换一枚
                  </button>
                </div>
              </label>

              <Slider
                label="温度"
                value={temp}
                min={INCUBATION_BOUNDS.temp.min}
                max={INCUBATION_BOUNDS.temp.max}
                step={INCUBATION_BOUNDS.temp.step}
                unit="℃"
                onChange={setTemp}
              />
              <Slider
                label="天数"
                value={days}
                min={INCUBATION_BOUNDS.days.min}
                max={INCUBATION_BOUNDS.days.max}
                step={INCUBATION_BOUNDS.days.step}
                unit=" 天"
                onChange={setDays}
              />
              <Slider
                label="湿度"
                value={humidity}
                min={INCUBATION_BOUNDS.humidity.min}
                max={INCUBATION_BOUNDS.humidity.max}
                step={INCUBATION_BOUNDS.humidity.step}
                unit="%"
                onChange={setHumidity}
              />

              <TsdCurve temp={temp} />

              <button type="button" disabled={busy} onClick={() => void handleHatch()}>
                {busy ? '孵化中…' : '开始孵化'}
              </button>
              {hatchNote ? <p className="note">{hatchNote}</p> : null}
            </div>
          </div>

          {result ? (
            <HatchResult
              record={result}
              onView={() => onOpenTerrarium(result.species, result.seed ?? seed)}
              onCopy={copyCode}
            />
          ) : null}
        </article>

        <article className="card">
          <h3>鉴定台</h3>
          <p className="muted">
            鉴定只给出品相区间与稀有度，不直接显示真值。普通鉴定误差 ±8，高级鉴定 ±3，区间始终包含真值。
          </p>

          <label className="field">
            根代码
            <input
              value={inspectCode}
              placeholder="TS1-XXXXX-XXXXX-XXXXX-XXXXX"
              onChange={(event) => setInspectCode(event.target.value)}
            />
          </label>

          <div className="segmented" role="group" aria-label="鉴定档位">
            <button
              type="button"
              className={inspectLevel === 'basic' ? 'active' : ''}
              onClick={() => setInspectLevel('basic')}
            >
              普通 ±8
            </button>
            <button
              type="button"
              className={inspectLevel === 'advanced' ? 'active' : ''}
              onClick={() => setInspectLevel('advanced')}
            >
              高级 ±3
            </button>
          </div>

          <button type="button" onClick={() => void handleInspect()}>
            送检
          </button>
          {inspectNote ? <p className="note">{inspectNote}</p> : null}

          {report ? <CertificateCard report={report} /> : null}
        </article>

        <article className="card collection-card">
          <h3>收藏 · 本地交易</h3>
          <p className="muted">
            把根代码发给朋友即可交换；对方粘贴后离线校验，无需服务器。离线无法防复制，本作只做分享机制。
          </p>

          <label className="field">
            导入根代码（按当前物种校验）
            <div className="seed-row">
              <input
                value={importCode}
                placeholder="粘贴朋友的根代码"
                onChange={(event) => setImportCode(event.target.value)}
              />
              <button
                type="button"
                className="ghost"
                disabled={importBusy}
                onClick={() => void handleImport()}
              >
                校验并收藏
              </button>
            </div>
          </label>
          {importNote ? <p className="note">{importNote}</p> : null}

          <ul className="hatch-list">
            {records.map((row) => (
              <li key={row.id}>
                <div className="hatch-list-main">
                  <span className={`rarity rarity-${row.rarity}`}>
                    {RARITY_LABELS[row.rarity] ?? row.rarity}
                  </span>
                  <strong>{speciesName(row.species)}</strong>
                  <span className="muted small">
                    {SEX_LABELS[row.sex] ?? row.sex} · 品相 {formatQuality(row.quality)}
                  </span>
                </div>
                <div className="hatch-list-side">
                  <code>{row.code.slice(0, 14)}…</code>
                  <button type="button" className="ghost mini" onClick={() => void openRecord(row)}>
                    查看
                  </button>
                </div>
                <div className="hatch-list-meta">
                  {row.source === 'import'
                    ? '导入'
                    : `${row.tempC.toFixed(1)}℃ · ${row.days} 天 · 湿度 ${row.humidity.toFixed(0)}%`}
                  <span> · {formatDate(row.createdAt)}</span>
                </div>
              </li>
            ))}
            {records.length === 0 ? (
              <li className="empty-row">还没有记录，先孵化一枚蛋或导入一条根代码。</li>
            ) : null}
          </ul>
        </article>

        <article className="card">
          <h3>概率公示</h3>
          <p className="muted">所有随机来源都可查，保证每一只龟的性状都能解释。</p>
          <ul className="odds-list">
            <li>
              <span>白化</span>
              <strong>1%</strong>
            </li>
            <li>
              <span>错甲</span>
              <strong>6%</strong>
            </li>
            <li>
              <span>甲壳纹样（4 种）</span>
              <strong>各 25%</strong>
            </li>
            <li>
              <span>体型系数</span>
              <strong>0.85–1.15</strong>
            </li>
            <li>
              <span>TSD 低温 ≤27℃</span>
              <strong>雌性 8%</strong>
            </li>
            <li>
              <span>TSD 29℃</span>
              <strong>雌性 50%</strong>
            </li>
            <li>
              <span>TSD 高温 ≥31℃</span>
              <strong>雌性 92%</strong>
            </li>
          </ul>
          <p className="save-meta">
            品相 Q = 0.35 纹样 + 0.25 体型 + 0.15 健康 + 0.15 血统 + 0.10 稀有变异。
          </p>
          <p className="save-meta">
            稀有度按变异与纹样评分映射到普通 / 少见 / 稀有 / 珍稀 / 极珍五档。
          </p>
        </article>
      </div>
    </section>
  );
}

function Slider({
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
    <label className="field slider-field">
      <span>
        {label}
        <strong>
          {value}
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

function TsdCurve({ temp }: { temp: number }) {
  const width = 340;
  const height = 140;
  const padX = 30;
  const padY = 14;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2 - 12;
  const xs = (t: number) => padX + ((t - 26) / 7) * plotW;
  const ys = (p: number) => padY + (1 - p) * plotH;

  const line = Array.from({ length: 36 }, (_, index) => {
    const t = 26 + (index / 35) * 7;
    return `${xs(t).toFixed(1)},${ys(femaleProbability(t)).toFixed(1)}`;
  }).join(' ');

  const markerX = xs(temp);
  const markerY = ys(femaleProbability(temp));

  return (
    <svg className="tsd" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="TSD 性别决定曲线">
      <defs>
        <linearGradient id="tsdFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a7d9b" stopOpacity="0.28" />
          <stop offset="1" stopColor="#4a7d9b" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {[0, 0.5, 1].map((ratio) => (
        <g key={ratio}>
          <line className="tsd-grid" x1={padX} y1={ys(ratio)} x2={padX + plotW} y2={ys(ratio)} />
          <text className="tsd-axis" x={4} y={ys(ratio) + 4}>
            {Math.round(ratio * 100)}%
          </text>
        </g>
      ))}
      {[27, 29, 31].map((t) => (
        <line key={t} className="tsd-mark" x1={xs(t)} y1={padY} x2={xs(t)} y2={padY + plotH} />
      ))}
      {[26, 27, 29, 31, 33].map((t) => (
        <text key={t} className="tsd-axis" x={xs(t)} y={height - 2} textAnchor="middle">
          {t}℃
        </text>
      ))}

      <polygon
        points={`${padX},${padY + plotH} ${line} ${padX + plotW},${padY + plotH}`}
        fill="url(#tsdFill)"
      />
      <polyline className="tsd-line" points={line} />
      <circle className="tsd-dot" cx={markerX} cy={markerY} r="5" />
      <text
        className="tsd-tip"
        x={Math.min(markerX + 10, width - 66)}
        y={Math.max(markerY - 9, 12)}
      >
        雌性 {(femaleProbability(temp) * 100).toFixed(0)}%
      </text>
    </svg>
  );
}

function HatchResult({
  record,
  onView,
  onCopy,
}: {
  record: HatchRecord;
  onView: () => void;
  onCopy: (code: string) => void;
}) {
  const quality = record.quality;
  const total = qualityTotal(quality);
  const breakdown = typeof quality === 'number' ? null : quality;

  return (
    <div className="hatch-result">
      <div className="hatch-head">
        <span className="hatch-tag">出壳</span>
        <strong className="hatch-sex">{record.sexLabel ?? SEX_LABELS[record.sex] ?? '未知'}</strong>
        <span className={`rarity rarity-${record.rarity}`}>
          {record.rarityLabel ?? RARITY_LABELS[record.rarity] ?? record.rarity}
        </span>
        <span className="hatch-score">
          品相 <strong>{formatQuality(total)}</strong>
        </span>
      </div>

      {breakdown ? (
        <div className="quality-bars">
          {QUALITY_PARTS.map((part) => (
            <div key={part.key} className="quality-bar">
              <span>{part.label}</span>
              <div className="bar">
                <div className="bar-fill" style={{ width: `${Math.max(0, Math.min(100, breakdown[part.key]))}%` }} />
              </div>
              <em>{formatQuality(breakdown[part.key])}</em>
            </div>
          ))}
        </div>
      ) : null}

      <div className="trait-row">
        <span className="tag">
          {PATTERN_LABELS[record.genome?.pattern ?? ''] ?? record.genome?.pattern ?? '—'}
        </span>
        <span className="tag">体型 ×{(record.sizeFactor ?? record.genome?.sizeFactor ?? 1).toFixed(2)}</span>
        {record.genome?.albino ? <span className="tag tag-rare">白化</span> : null}
        {record.genome?.extraScute ? <span className="tag tag-rare">错甲</span> : null}
      </div>

      <code className="code-line">{record.code}</code>
      <p className="save-meta">
        {record.tempC?.toFixed(1)}℃ · {record.days} 天 · 湿度 {record.humidity?.toFixed(0)}% · 雌性概率{' '}
        {((record.femaleChance ?? 0) * 100).toFixed(0)}%
      </p>

      <div className="save-row">
        <button type="button" className="ghost" onClick={() => onCopy(record.code)}>
          复制代码
        </button>
        <button type="button" className="ghost" onClick={onView}>
          在生态箱查看
        </button>
      </div>
    </div>
  );
}

function CertificateCard({ report }: { report: InspectionReport }) {
  return (
    <div className="certificate">
      <div className="certificate-head">
        <span>鉴定证书</span>
        <span className={`rarity rarity-${report.rarity}`}>
          {report.rarityLabel ?? RARITY_LABELS[report.rarity] ?? report.rarity}
        </span>
      </div>

      <div className="certificate-score">
        <strong>{formatQuality(report.low)}</strong>
        <span>—</span>
        <strong>{formatQuality(report.high)}</strong>
        <em>±{report.margin}</em>
      </div>
      <p className="save-meta">
        估计值 {formatQuality(report.estimate)} · {report.levelLabel} · 证书号 {report.certificate}
      </p>
      <code className="code-line">{report.code}</code>
    </div>
  );
}
