import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { SPECIES, findSpecies } from '../data/species';
import { distributionText, introOf } from '../data/intros';

interface RealJournalProps {
  tauri: boolean;
}

interface RealPetRow {
  id: number;
  speciesCode: string;
  name: string;
  acquiredAt: string;
  priceMinor: number;
  currency: string;
  source: string;
  photoPath: string | null;
  photoData: string | null;
  notes: string;
  shellLengthMm: number | null;
  weightG: number | null;
  createdAt: number;
  logCount: number;
  lastLogAt: number;
}

interface RealLogRow {
  id: number;
  petId: number;
  kind: string;
  note: string;
  weightG: number | null;
  shellLengthMm: number | null;
  costMinor: number;
  loggedAt: number;
  createdAt: number;
}

interface SpeciesNoteRow {
  speciesCode: string;
  status: string;
  note: string;
  firstKeptAt: string | null;
  updatedAt: number;
}

interface RealStats {
  pets: number;
  logs: number;
  photos: number;
  spendMinor: number;
}

interface PetsReply {
  pets: RealPetRow[];
  stats: RealStats;
}

interface LogsReply {
  logs: RealLogRow[];
}

interface NotesReply {
  notes: SpeciesNoteRow[];
}

interface LogReply {
  log: RealLogRow;
  logs: RealLogRow[];
  stats: RealStats;
}

const LOG_KINDS: { key: string; label: string; hint: string }[] = [
  { key: 'feed', label: '投喂', hint: '吃了什么、食量如何' },
  { key: 'water', label: '换水', hint: '换水量与水温' },
  { key: 'bask', label: '晒背', hint: '晒背时长与状态' },
  { key: 'med', label: '用药', hint: '药品与剂量' },
  { key: 'measure', label: '测量', hint: '本次称重与量甲' },
  { key: 'note', label: '备注', hint: '行为、蜕皮、异常等' },
];

const LOG_LABELS: Record<string, string> = Object.fromEntries(
  LOG_KINDS.map((item) => [item.key, item.label]),
);

const STATUS_LABELS: Record<string, string> = {
  kept: '已养',
  seen: '见过',
  want: '想养',
  none: '未记录',
};

const CURRENCIES: Record<string, string> = { CNY: '元', USD: '美元', EUR: '欧元' };
const SOURCES = ['人工繁育', '朋友赠予', '救助接收', '线下龟市', '其他'];

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function money(minor: number, currency = 'CNY'): string {
  const value = minor / 100;
  return `${value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} ${
    CURRENCIES[currency] ?? currency
  }`;
}

/** 测量值保留一位小数，避免 f32 精度在界面上露馅。 */
function decimal(value: number, digits = 1): string {
  return value.toFixed(digits).replace(/\.0+$/, '');
}

function formatMoment(seconds: number): string {
  if (!seconds) return '暂无记录';
  return new Date(seconds * 1000).toLocaleString('zh-CN', {
    hour12: false,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function monthKeyOfDate(text: string): string {
  return text.slice(0, 7);
}

function monthKeyOfSeconds(seconds: number): string {
  const date = new Date(seconds * 1000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** 用 canvas 重新编码，去掉 EXIF 并限制长边，避免把原图原样塞进存档。 */
async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('图片解码失败'));
      element.src = url;
    });
    const maxSide = 1280;
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法处理照片');
    context.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function RealJournal({ tauri }: RealJournalProps) {
  const [pets, setPets] = useState<RealPetRow[]>([]);
  const [stats, setStats] = useState<RealStats>({ pets: 0, logs: 0, photos: 0, spendMinor: 0 });
  const [notes, setNotes] = useState<SpeciesNoteRow[]>([]);
  const [allLogs, setAllLogs] = useState<RealLogRow[]>([]);
  const [logs, setLogs] = useState<RealLogRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [exportPath, setExportPath] = useState('');

  const [form, setForm] = useState({
    speciesCode: SPECIES[0].code,
    name: '',
    acquiredAt: today(),
    price: '',
    currency: 'CNY',
    source: '人工繁育',
    shell: '',
    weight: '',
    notes: '',
  });
  const [photoData, setPhotoData] = useState<string | null>(null);

  const [logDraft, setLogDraft] = useState({
    note: '',
    weight: '',
    shell: '',
    cost: '',
  });

  const [filter, setFilter] = useState<'all' | 'kept' | 'want' | 'seen'>('all');
  const [codexPick, setCodexPick] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState({ status: 'want', note: '' });

  const selected = useMemo(
    () => pets.find((item) => item.id === selectedId) ?? null,
    [pets, selectedId],
  );
  const selectedSpecies = selected ? findSpecies(selected.speciesCode) : null;

  const reload = useCallback(async () => {
    if (!tauri) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const [petReply, noteReply, logReply] = await Promise.all([
        invoke<PetsReply>('sim_real_pets'),
        invoke<NotesReply>('sim_real_notes'),
        invoke<LogsReply>('sim_real_logs', { petId: 0 }),
      ]);
      setPets(petReply.pets);
      setStats(petReply.stats);
      setNotes(noteReply.notes);
      setAllLogs(logReply.logs);
      setSelectedId((prev) => prev ?? petReply.pets[0]?.id ?? null);
    } catch (cause) {
      setMessage(typeof cause === 'string' ? cause : '手账读取失败');
    }
  }, [tauri]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!tauri || selectedId == null) {
      setLogs([]);
      return;
    }
    let cancelled = false;
    import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke<LogsReply>('sim_real_logs', { petId: selectedId }))
      .then((reply) => {
        if (!cancelled) setLogs(reply.logs);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [tauri, selectedId]);

  const noteMap = useMemo(
    () => new Map(notes.map((item) => [item.speciesCode, item])),
    [notes],
  );

  const weightPoints = useMemo(() => {
    const points = logs
      .filter((item) => item.weightG != null)
      .map((item) => ({
        label: formatMoment(item.loggedAt),
        value: item.weightG as number,
      }))
      .reverse();
    return points;
  }, [logs]);

  const shellPoints = useMemo(() => {
    const points = logs
      .filter((item) => item.shellLengthMm != null)
      .map((item) => ({
        label: formatMoment(item.loggedAt),
        value: item.shellLengthMm as number,
      }))
      .reverse();
    return points;
  }, [logs]);

  const monthly = useMemo(() => {
    const keys: string[] = [];
    for (let index = 5; index >= 0; index -= 1) {
      const date = new Date();
      date.setMonth(date.getMonth() - index);
      keys.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
    }
    const totals = new Map(keys.map((key) => [key, 0]));
    for (const pet of pets) {
      if (pet.currency !== 'CNY') continue;
      const key = monthKeyOfDate(pet.acquiredAt);
      if (totals.has(key)) totals.set(key, (totals.get(key) ?? 0) + pet.priceMinor);
    }
    for (const log of allLogs) {
      const key = monthKeyOfSeconds(log.loggedAt);
      if (totals.has(key)) totals.set(key, (totals.get(key) ?? 0) + log.costMinor);
    }
    const peak = Math.max(1, ...totals.values());
    return keys.map((key) => ({ key, value: totals.get(key) ?? 0, peak }));
  }, [pets, allLogs]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    try {
      const data = await shrinkPhoto(file);
      setPhotoData(data);
    } catch {
      setMessage('照片处理失败，请换一张 JPG / PNG 图片');
    }
  }

  async function submitPet(event: FormEvent) {
    event.preventDefault();
    if (!tauri) {
      setMessage('浏览器预览未连接内核，请打开 Tauri 窗口');
      return;
    }
    if (!form.name.trim()) {
      setMessage('请给这只龟起个名字');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<PetsReply>('sim_real_add_pet', {
        input: {
          species_code: form.speciesCode,
          name: form.name.trim(),
          acquired_at: form.acquiredAt,
          price_minor: Math.round(Number(form.price || 0) * 100),
          currency: form.currency,
          source: form.source,
          notes: form.notes.trim(),
          shell_length_mm: form.shell ? Number(form.shell) : null,
          weight_g: form.weight ? Number(form.weight) : null,
        },
      });
      setPets(reply.pets);
      setStats(reply.stats);
      const created = reply.pets.reduce(
        (best, item) => (best == null || item.id > best.id ? item : best),
        null as RealPetRow | null,
      );
      if (created) {
        setSelectedId(created.id);
        if (photoData) {
          await invoke('sim_real_photo', { petId: created.id, dataUrl: photoData });
        }
      }
      setForm((prev) => ({
        ...prev,
        name: '',
        price: '',
        shell: '',
        weight: '',
        notes: '',
        acquiredAt: today(),
      }));
      setPhotoData(null);
      setMessage(created ? `已把「${created.name}」写进现实手账` : '已写入手账');
      await reload();
    } catch (cause) {
      setMessage(typeof cause === 'string' ? cause : '录入失败');
    } finally {
      setBusy(false);
    }
  }

  async function addLog(kind: string) {
    if (!selected) {
      setMessage('先选择一只龟');
      return;
    }
    if (!tauri) return;
    setBusy(true);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<LogReply>('sim_real_log', {
        input: {
          pet_id: selected.id,
          kind,
          note: logDraft.note.trim(),
          weight_g: logDraft.weight ? Number(logDraft.weight) : null,
          shell_length_mm: logDraft.shell ? Number(logDraft.shell) : null,
          cost_minor: logDraft.cost ? Math.round(Number(logDraft.cost) * 100) : 0,
        },
      });
      setLogs(reply.logs);
      setStats(reply.stats);
      setLogDraft({ note: '', weight: '', shell: '', cost: '' });
      setMessage(`已记录：${LOG_LABELS[kind] ?? kind}`);
      await reload();
    } catch (cause) {
      setMessage(typeof cause === 'string' ? cause : '记录失败');
    } finally {
      setBusy(false);
    }
  }

  async function exportBackup() {
    if (!tauri) {
      setMessage('浏览器预览无法导出备份');
      return;
    }
    setBusy(true);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<{
        path: string;
        bytes: number;
        pets: number;
        logs: number;
        photos: number;
      }>('sim_real_export');
      setExportPath(reply.path);
      setMessage(
        `已导出 ${reply.pets} 只龟 / ${reply.logs} 条记录 / ${reply.photos} 张照片（${(
          reply.bytes / 1024
        ).toFixed(1)} KB）`,
      );
    } catch (cause) {
      setMessage(typeof cause === 'string' ? cause : '导出失败');
    } finally {
      setBusy(false);
    }
  }

  function openCodexEditor(code: string) {
    const existing = noteMap.get(code);
    setCodexPick(code);
    setNoteDraft({
      status: existing?.status ?? 'want',
      note: existing?.note ?? '',
    });
  }

  async function saveNote() {
    if (!codexPick) return;
    if (!tauri) {
      setMessage('浏览器预览未连接内核');
      return;
    }
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<{ note: SpeciesNoteRow }>('sim_real_set_note', {
        input: { species_code: codexPick, status: noteDraft.status, note: noteDraft.note },
      });
      setNotes((prev) => {
        const rest = prev.filter((item) => item.speciesCode !== reply.note.speciesCode);
        return [reply.note, ...rest];
      });
      setMessage('图鉴手记已保存');
      setCodexPick(null);
    } catch (cause) {
      setMessage(typeof cause === 'string' ? cause : '保存手记失败');
    }
  }

  const filteredSpecies = SPECIES.filter((item) => {
    if (filter === 'all') return true;
    return noteMap.get(item.code)?.status === filter;
  });
  const keptCount = notes.filter((item) => item.status === 'kept').length;
  const pickedSpecies = codexPick ? findSpecies(codexPick) : null;

  return (
    <section className="journal" aria-label="现实养龟手账">
      <header className="codex-head">
        <div>
          <h2>现实养龟手账</h2>
          <p className="muted">
            把真实世界的龟也记进来：购入信息、每日投喂、换水、晒背与测量，照片只存在本机。
            所有记录可一键导出为自包含备份。
          </p>
        </div>
        <div className="codex-meta">
          <span className="chip chip-ok">{stats.pets} 只龟</span>
          <span className="chip">{stats.logs} 条记录</span>
          <span className="chip">{stats.photos} 张照片</span>
          <span className="chip">累计 {money(stats.spendMinor)}</span>
          <button type="button" className="chip chip-action" onClick={() => void exportBackup()}>
            导出备份
          </button>
        </div>
      </header>

      {message ? <p className="note">{message}</p> : null}
      {exportPath ? (
        <p className="save-meta" title={exportPath}>
          最近备份：{exportPath}
        </p>
      ) : null}

      <div className="journal-grid">
        <div className="journal-side">
          <article className="card">
            <h2>录入一只龟</h2>
            <form className="journal-form" onSubmit={(event) => void submitPet(event)}>
              <label className="field">
                物种
                <select
                  value={form.speciesCode}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, speciesCode: event.target.value }))
                  }
                >
                  {SPECIES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.names.zh} · {item.names.latin}
                    </option>
                  ))}
                </select>
              </label>
              <div className="field-row">
                <label className="field">
                  昵称
                  <input
                    value={form.name}
                    placeholder="例如 小缘"
                    onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                  />
                </label>
                <label className="field">
                  购入日期
                  <input
                    type="date"
                    value={form.acquiredAt}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, acquiredAt: event.target.value }))
                    }
                  />
                </label>
              </div>
              <div className="field-row">
                <label className="field">
                  价格
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.price}
                    placeholder="0"
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, price: event.target.value }))
                    }
                  />
                </label>
                <label className="field">
                  币种
                  <select
                    value={form.currency}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, currency: event.target.value }))
                    }
                  >
                    {Object.keys(CURRENCIES).map((key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  来源
                  <select
                    value={form.source}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, source: event.target.value }))
                    }
                  >
                    {SOURCES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="field-row">
                <label className="field">
                  甲长 mm
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={form.shell}
                    placeholder="如 78"
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, shell: event.target.value }))
                    }
                  />
                </label>
                <label className="field">
                  体重 g
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={form.weight}
                    placeholder="如 96"
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, weight: event.target.value }))
                    }
                  />
                </label>
              </div>
              <label className="field">
                备注
                <textarea
                  rows={2}
                  value={form.notes}
                  placeholder="来源、性格、健康情况…"
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, notes: event.target.value }))
                  }
                />
              </label>

              <div className="photo-picker">
                <label className="photo-button">
                  拍照 / 选择照片
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(event) => void handleFile(event.target.files?.[0])}
                  />
                </label>
                {photoData ? (
                  <img className="photo-preview" src={photoData} alt="待上传的龟照片" />
                ) : (
                  <span className="muted small">照片会压缩到 1280px 并去掉 EXIF</span>
                )}
              </div>

              <button type="submit" disabled={busy}>
                {busy ? '保存中…' : '保存到现实手账'}
              </button>
            </form>
          </article>

          <article className="card">
            <h2>我的龟 · {pets.length}</h2>
            {pets.length === 0 ? (
              <p className="muted small">还没有记录。先录入第一只真实饲养的龟。</p>
            ) : (
              <ul className="pet-list">
                {pets.map((pet) => {
                  const species = findSpecies(pet.speciesCode);
                  return (
                    <li key={pet.id}>
                      <button
                        type="button"
                        className={`pet-row ${pet.id === selectedId ? 'active' : ''}`}
                        onClick={() => setSelectedId(pet.id)}
                      >
                        {pet.photoData ? (
                          <img src={pet.photoData} alt={`${pet.name} 的照片`} />
                        ) : (
                          <span className="pet-avatar" aria-hidden="true">
                            {species.names.zh.slice(0, 1)}
                          </span>
                        )}
                        <span className="pet-row-text">
                          <strong>{pet.name}</strong>
                          <em>
                            {species.names.zh} · {pet.logCount} 条记录
                          </em>
                          <em>
                            购入 {pet.acquiredAt} · {money(pet.priceMinor, pet.currency)}
                          </em>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </article>
        </div>

        <div className="journal-main">
          {selected ? (
            <>
              <article className="card journal-detail">
                <header className="journal-detail-head">
                  {selected.photoData ? (
                    <img src={selected.photoData} alt={`${selected.name} 的照片`} />
                  ) : (
                    <span className="pet-avatar large" aria-hidden="true">
                      {selectedSpecies?.names.zh.slice(0, 1) ?? '龟'}
                    </span>
                  )}
                  <div>
                    <h2>{selected.name}</h2>
                    <p className="muted small">
                      {selectedSpecies?.names.zh} · {selectedSpecies?.names.latin}
                    </p>
                    <p className="muted small">
                      {selected.acquiredAt} 购入 · {selected.source} ·{' '}
                      {money(selected.priceMinor, selected.currency)}
                    </p>
                  </div>
                  <dl className="journal-facts">
                    <div>
                      <dt>甲长</dt>
                      <dd>{selected.shellLengthMm ? `${decimal(selected.shellLengthMm)} mm` : '—'}</dd>
                    </div>
                    <div>
                      <dt>体重</dt>
                      <dd>{selected.weightG ? `${decimal(selected.weightG)} g` : '—'}</dd>
                    </div>
                    <div>
                      <dt>记录</dt>
                      <dd>{selected.logCount}</dd>
                    </div>
                  </dl>
                </header>
                {selected.notes ? <p className="muted small">{selected.notes}</p> : null}

                <div className="log-compose">
                  <div className="field-row">
                    <label className="field">
                      本次体重 g
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={logDraft.weight}
                        onChange={(event) =>
                          setLogDraft((prev) => ({ ...prev, weight: event.target.value }))
                        }
                      />
                    </label>
                    <label className="field">
                      本次甲长 mm
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={logDraft.shell}
                        onChange={(event) =>
                          setLogDraft((prev) => ({ ...prev, shell: event.target.value }))
                        }
                      />
                    </label>
                    <label className="field">
                      花费 元
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={logDraft.cost}
                        onChange={(event) =>
                          setLogDraft((prev) => ({ ...prev, cost: event.target.value }))
                        }
                      />
                    </label>
                  </div>
                  <label className="field">
                    备注
                    <input
                      value={logDraft.note}
                      placeholder="今天吃了三片菜叶，晒背 40 分钟…"
                      onChange={(event) =>
                        setLogDraft((prev) => ({ ...prev, note: event.target.value }))
                      }
                    />
                  </label>
                  <div className="log-buttons">
                    {LOG_KINDS.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        title={item.hint}
                        disabled={busy}
                        onClick={() => void addLog(item.key)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </article>

              <div className="journal-charts">
                <article className="card">
                  <h2>体重曲线</h2>
                  <MiniChart points={weightPoints} unit="g" />
                </article>
                <article className="card">
                  <h2>甲长曲线</h2>
                  <MiniChart points={shellPoints} unit="mm" />
                </article>
              </div>

              <article className="card">
                <h2>月度开销（近 6 个月）</h2>
                <div className="month-bars">
                  {monthly.map((item) => (
                    <div key={item.key} className="month-bar">
                      <span className="month-bar-fill" style={{ height: `${(item.value / item.peak) * 100}%` }} />
                      <em>{item.key.slice(5)} 月</em>
                      <strong>{money(item.value)}</strong>
                    </div>
                  ))}
                </div>
              </article>

              <article className="card">
                <h2>时间线</h2>
                {logs.length === 0 ? (
                  <p className="muted small">还没有记录。用上方按钮记下今天的照料。</p>
                ) : (
                  <ul className="log-timeline">
                    {logs.map((log) => (
                      <li key={log.id} className={`log-${log.kind}`}>
                        <span className="log-kind">{LOG_LABELS[log.kind] ?? log.kind}</span>
                        <div>
                          <strong>{formatMoment(log.loggedAt)}</strong>
                          {log.note ? <p>{log.note}</p> : null}
                          <div className="log-meta">
                            {log.weightG != null ? <span>体重 {decimal(log.weightG)} g</span> : null}
                            {log.shellLengthMm != null ? (
                              <span>甲长 {decimal(log.shellLengthMm)} mm</span>
                            ) : null}
                            {log.costMinor > 0 ? <span>花费 {money(log.costMinor)}</span> : null}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            </>
          ) : (
            <article className="card">
              <h2>还没有选中的龟</h2>
              <p className="muted small">在左侧录入或选择一只龟，就能开始记录日常。</p>
            </article>
          )}
        </div>
      </div>

      <section className="real-codex" aria-label="现实龟图鉴">
        <header className="real-codex-head">
          <div>
            <h2>现实龟图鉴</h2>
            <p className="muted small">
              已养 {keptCount} / {SPECIES.length} 种。首次录入手账会自动标记为「已养」，
              也可以手动记录见过或想养的物种。
            </p>
          </div>
          <div className="codex-meta">
            {(['all', 'kept', 'want', 'seen'] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={`chip chip-filter ${filter === key ? 'active' : ''}`}
                onClick={() => setFilter(key)}
              >
                {key === 'all' ? '全部' : STATUS_LABELS[key]}
              </button>
            ))}
          </div>
        </header>

        {pickedSpecies ? (
          <article className="card real-codex-editor">
            <header>
              <h3>
                {pickedSpecies.names.zh} <span className="latin">{pickedSpecies.names.latin}</span>
              </h3>
              <button type="button" className="chip chip-action" onClick={() => setCodexPick(null)}>
                关闭
              </button>
            </header>
            <p className="muted small">
              {pickedSpecies.adultSizeCm[0]}–{pickedSpecies.adultSizeCm[1]} cm ·{' '}
              {pickedSpecies.iucn} · {pickedSpecies.isExtinct ? '化石复原' : '现存物种'}
            </p>
            <div className="field-row">
              <label className="field">
                状态
                <select
                  value={noteDraft.status}
                  onChange={(event) =>
                    setNoteDraft((prev) => ({ ...prev, status: event.target.value }))
                  }
                >
                  <option value="kept">已养</option>
                  <option value="seen">见过</option>
                  <option value="want">想养</option>
                  <option value="none">未记录</option>
                </select>
              </label>
              <label className="field grow">
                手记
                <input
                  value={noteDraft.note}
                  placeholder="在哪见到、饲养感受、计划…"
                  onChange={(event) =>
                    setNoteDraft((prev) => ({ ...prev, note: event.target.value }))
                  }
                />
              </label>
            </div>
            <button type="button" onClick={() => void saveNote()}>
              保存手记
            </button>
          </article>
        ) : null}

        <div className="real-codex-grid">
          {filteredSpecies.map((species) => {
            const note = noteMap.get(species.code);
            return (
              <button
                key={species.code}
                type="button"
                className={`real-codex-card status-${note?.status ?? 'none'}`}
                onClick={() => openCodexEditor(species.code)}
              >
                <div>
                  <strong>{species.names.zh}</strong>
                  <span className="latin">{species.names.latin}</span>
                </div>
                <span className={`iucn iucn-${species.iucn.toLowerCase()}`}>
                  {species.isExtinct ? 'EX' : species.iucn}
                </span>
                <em>{STATUS_LABELS[note?.status ?? 'none']}</em>
                <p className="real-codex-intro">{introOf(species)}</p>
                <small className="real-codex-region">分布：{distributionText(species)}</small>
                {note?.note ? <p>{note.note}</p> : null}
              </button>
            );
          })}
        </div>
      </section>
    </section>
  );
}

function MiniChart({ points, unit }: { points: { label: string; value: number }[]; unit: string }) {
  if (points.length < 2) {
    return (
      <p className="muted small">
        至少两次测量后才会生成曲线（当前 {points.length} 次）。
      </p>
    );
  }
  const width = 340;
  const height = 130;
  const pad = 26;
  const values = points.map((item) => item.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = points.map((item, index) => ({
    x: pad + (index * (width - pad * 2)) / (points.length - 1),
    y: height - pad - ((item.value - min) / span) * (height - pad * 2),
    ...item,
  }));
  const path = coords.map((point) => `${point.x},${point.y}`).join(' ');

  return (
    <div className="mini-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${unit} 变化曲线`}>
        {[0, 0.5, 1].map((ratio) => (
          <line
            key={ratio}
            x1={pad}
            x2={width - pad}
            y1={pad + ratio * (height - pad * 2)}
            y2={pad + ratio * (height - pad * 2)}
            className="chart-grid"
          />
        ))}
        <polyline points={path} className="chart-line" />
        {coords.map((point) => (
          <g key={point.label + point.value}>
            <circle cx={point.x} cy={point.y} r={3.5} className="chart-dot">
              <title>
                {point.label} · {decimal(point.value)} {unit}
              </title>
            </circle>
          </g>
        ))}
        <text x={pad} y={height - 6} className="chart-label">
          {decimal(points[0].value)} {unit}
        </text>
        <text x={width - pad} y={height - 6} textAnchor="end" className="chart-label">
          {decimal(points[points.length - 1].value)} {unit}
        </text>
      </svg>
    </div>
  );
}
