import { useCallback, useEffect, useMemo, useState } from 'react';
import { SPECIES, findSpecies } from '../data/species';
import type { ExamQuestion, ExamReply, KeeperView } from '../lib/keeper';

interface ProtectionProps {
  tauri: boolean;
  onKeeperChange?: (keeper: KeeperView) => void;
}

interface ProtectionLevel {
  rank: number;
  title: string;
  nextAt: number | null;
}

interface ProtectionView {
  points: number;
  rescues: number;
  treated: number;
  releases: number;
  level: ProtectionLevel;
}

interface RescueCase {
  id: number;
  speciesCode: string;
  iucn: string;
  stage: string;
  health: number;
  createdAt: number;
  updatedAt: number;
}

interface ProtectionReply {
  protection: ProtectionView;
  cases: RescueCase[];
  activeCases: number;
}

interface ActionReply {
  case: RescueCase;
  page: ProtectionReply;
}

const STAGE_LABELS: Record<string, string> = {
  intake: '刚接收',
  treated: '治疗稳定',
  released: '已放归',
};

const IUCN_LABELS: Record<string, string> = {
  CR: '极危',
  EN: '濒危',
  VU: '易危',
  NT: '近危',
  LC: '无危',
  EX: '灭绝',
};

function saleStatus(species: (typeof SPECIES)[number]): {
  label: string;
  tone: 'ban' | 'strict' | 'permit' | 'free';
  note: string;
} {
  if (species.isExtinct || species.iucn === 'EX') {
    return { label: '仅作档案', tone: 'ban', note: '已灭绝，只存在于科普与复原模型' };
  }
  if (species.tradePolicy === 'prohibited' || species.tradePolicy === 'banned') {
    return { label: '禁止交易', tone: 'ban', note: '列入保护名录，禁止商业买卖' };
  }
  if (species.iucn === 'CR') {
    return { label: '保育繁育', tone: 'strict', note: '极危物种仅限保育繁育，不得商业出售' };
  }
  if (['EN', 'VU'].includes(species.iucn)) {
    return { label: '凭证交易', tone: 'permit', note: '人工繁育个体可凭繁育记录交易，野生个体禁售' };
  }
  return { label: '可交易', tone: 'free', note: '非受威胁物种，人工繁育个体可合法交易' };
}

function formatTime(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString('zh-CN', { hour12: false });
}

export function Protection({ tauri, onKeeperChange }: ProtectionProps) {
  const [page, setPage] = useState<ProtectionReply | null>(null);
  const [keeper, setKeeper] = useState<KeeperView | null>(null);
  const [speciesCode, setSpeciesCode] = useState(SPECIES[0].code);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [examReply, setExamReply] = useState<ExamReply | null>(null);

  const load = useCallback(async () => {
    if (!tauri) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const [protectionReply, keeperReply] = await Promise.all([
        invoke<ProtectionReply>('sim_protection'),
        invoke<KeeperView>('sim_keeper'),
      ]);
      setPage(protectionReply);
      setKeeper(keeperReply);
      onKeeperChange?.(keeperReply);
    } catch (cause) {
      setMessage(typeof cause === 'string' ? cause : '保护数据读取失败');
    }
  }, [tauri, onKeeperChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const protection = page?.protection;
  const level = protection?.level;
  const nextAt = level?.nextAt ?? null;
  const points = protection?.points ?? 0;
  const nextGap = nextAt != null ? Math.max(0, nextAt - points) : 0;
  const progress =
    nextAt != null && nextAt > 0 ? Math.min(100, (points / nextAt) * 100) : protection ? 100 : 0;

  const grouped = useMemo(() => {
    const rows = SPECIES.map((species) => ({ species, status: saleStatus(species) }));
    return {
      ban: rows.filter((item) => item.status.tone === 'ban'),
      strict: rows.filter((item) => item.status.tone === 'strict'),
      permit: rows.filter((item) => item.status.tone === 'permit'),
      free: rows.filter((item) => item.status.tone === 'free'),
    };
  }, []);

  async function startExam() {
    if (!tauri) {
      setMessage('浏览器预览未连接内核');
      return;
    }
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<{ questions: ExamQuestion[]; passScore: number }>(
        'sim_exam_questions',
      );
      setQuestions(reply.questions);
      setAnswers({});
      setExamReply(null);
      setMessage(`题库共 ${reply.questions.length} 题，答对 80% 即可通过`);
    } catch (cause) {
      setMessage(typeof cause === 'string' ? cause : '题库读取失败');
    }
  }

  async function submitExam() {
    if (!tauri || questions.length === 0) return;
    setBusy(true);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const ordered = questions.map((_, index) => answers[index] ?? 255);
      const reply = await invoke<ExamReply>('sim_exam_submit', { answers: ordered });
      setExamReply(reply);
      setKeeper(reply.keeper);
      onKeeperChange?.(reply.keeper);
      setMessage(
        reply.result.passed
          ? `通过考试：${reply.result.score} 分，执照等级提升到 Lv.${reply.keeper.licenseLevel}`
          : `未通过：${reply.result.score} 分，再复习一下题目`,
      );
    } catch (cause) {
      setMessage(typeof cause === 'string' ? cause : '交卷失败');
    } finally {
      setBusy(false);
    }
  }

  const answeredCount = questions.filter((_, index) => answers[index] != null).length;
  const selectedSpecies = findSpecies(speciesCode);
  const activeCases = (page?.cases ?? []).filter((item) => item.stage !== 'released');
  const releasedCases = (page?.cases ?? []).filter((item) => item.stage === 'released');

  async function runAction(command: string, args: Record<string, unknown>) {
    if (!tauri) {
      setMessage('浏览器预览未连接内核，请打开 Tauri 窗口');
      return;
    }
    setBusy(true);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const reply = await invoke<ActionReply>(command, args);
      setPage(reply.page);
      const keeperReply = await invoke<KeeperView>('sim_keeper');
      setKeeper(keeperReply);
      onKeeperChange?.(keeperReply);
      setMessage(
        command === 'sim_rescue_intake'
          ? `已接收 ${findSpecies(reply.case.speciesCode).names.zh}，记得先治疗`
          : command === 'sim_rescue_treat'
            ? `治疗完成，健康度 ${reply.case.health.toFixed(0)}`
            : `已放归 ${findSpecies(reply.case.speciesCode).names.zh}，当前保护积分 ${reply.page.protection.points}`,
      );
    } catch (cause) {
      setMessage(typeof cause === 'string' ? cause : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="protection" aria-label="动物保护">
      <header className="codex-head">
        <div>
          <h2>动物保护 · 救助与繁育</h2>
          <p className="muted">
            野生个体一律不可捕捉、不可买卖；保护名录物种禁止商业交易。接收受伤个体、治疗并放归，
            可以积累保护积分。游戏中只呈现人工繁育个体。
          </p>
        </div>
        <div className="codex-meta">
          <span className="chip chip-ok">保护积分 {protection?.points ?? 0}</span>
          <span className="chip">救助 {protection?.rescues ?? 0}</span>
          <span className="chip">治疗 {protection?.treated ?? 0}</span>
          <span className="chip">放归 {protection?.releases ?? 0}</span>
        </div>
      </header>

      {message ? <p className="note">{message}</p> : null}

      <div className="protection-grid">
        <article className="card keeper-license">
          <h2>动物保护饲养员执照</h2>
          <div className="level-head">
            <strong>Lv.{keeper?.licenseLevel ?? 0}</strong>
            <span>
              养龟经验 {keeper?.xp ?? 0} · {keeper?.xpLevel.title ?? '新手'}
            </span>
          </div>
          <p className="muted small">
            经验来源：天数 {keeper?.breakdown.day ?? 0} · 成交 {keeper?.breakdown.sales ?? 0} · 孵化{' '}
            {keeper?.breakdown.hatches ?? 0} · 手账 {keeper?.breakdown.realLogs ?? 0} · 保护{' '}
            {keeper?.breakdown.protection ?? 0}
          </p>
          <ul className="license-list">
            <li>Lv.1 初级 · 易危（VU）· 经验 150</li>
            <li>Lv.2 中级 · 濒危（EN）· 经验 300</li>
            <li>Lv.3 高级 · 极危（CR）/ 史前档案 · 经验 600</li>
          </ul>
          <p className="muted small">
            通过一次考试提升一级执照。保护物种引进还需要对应经验与 2 倍准入金。
          </p>
          <button type="button" onClick={() => void startExam()}>
            {questions.length > 0 ? '重新抽题' : '开始执照考试'}
          </button>
        </article>

        <article className="card">
          <h2>每日养龟科普</h2>
          <div className="daily-tip">
            <span>
              {keeper?.daily.date
                ? `今日科普 · ${new Date(Number(keeper.daily.date) * 86_400_000).toLocaleDateString('zh-CN', {
                    month: '2-digit',
                    day: '2-digit',
                  })}`
                : '今日科普'}
            </span>
            <p>{keeper?.daily.tip ?? '连接内核后每天更新一条养龟知识。'}</p>
          </div>
          <p className="muted small">每天自动轮换，共 {keeper?.daily.total ?? 0} 条。</p>
        </article>
      </div>

      {questions.length > 0 ? (
        <article className="card exam-panel">
          <header className="exam-head">
            <h2>执照考试</h2>
            <span>
              {examReply
                ? `${examReply.result.score} 分 · ${examReply.result.passed ? '通过' : '未通过'}`
                : `${answeredCount} / ${questions.length} 已作答`}
            </span>
          </header>
          <ol className="exam-list">
            {questions.map((question, index) => {
              const review = examReply?.review.find((item) => item.id === question.id);
              return (
                <li key={question.id}>
                  <p className="exam-prompt">
                    {index + 1}. {question.prompt}
                  </p>
                  <div className="exam-options">
                    {question.options.map((option, optionIndex) => {
                      const chosen = answers[index] === optionIndex;
                      const tone = review
                        ? optionIndex === review.answer
                          ? 'correct'
                          : chosen
                            ? 'wrong'
                            : ''
                        : chosen
                          ? 'selected'
                          : '';
                      return (
                        <button
                          key={option}
                          type="button"
                          className={tone}
                          disabled={examReply != null}
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [index]: optionIndex }))
                          }
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                  {review ? <p className="muted small">{review.explain}</p> : null}
                </li>
              );
            })}
          </ol>
          <div className="exam-actions">
            <button
              type="button"
              disabled={busy || answeredCount < questions.length || examReply != null}
              onClick={() => void submitExam()}
            >
              {examReply ? '已交卷' : '交卷'}
            </button>
            {examReply ? (
              <button type="button" className="ghost" onClick={() => void startExam()}>
                再考一次
              </button>
            ) : null}
          </div>
        </article>
      ) : null}

      <div className="protection-grid">
        <article className="card protection-level">
          <h2>保护等级</h2>
          <div className="level-head">
            <strong>{level?.title ?? '见习志愿者'}</strong>
            <span>Lv.{level?.rank ?? 1}</span>
          </div>
          <div className="bar level-bar">
            <div className="bar-fill" style={{ width: `${progress}%` }} />
          </div>
          <p className="muted small">
            {protection == null
              ? '连接内核后显示经验与升级进度'
              : nextAt != null
                ? `累计 ${points} 分，距离下一级还差 ${nextGap} 分`
                : '已达到最高等级：物种守护者'}
          </p>
          <ul className="level-list">
            <li>见习志愿者 · 0 分</li>
            <li>救助员 · 30 分</li>
            <li>保育员 · 80 分</li>
            <li>守护者 · 160 分</li>
            <li>物种守护者 · 300 分</li>
          </ul>
          <p className="muted small">
            积分规则：接收救助按 IUCN 等级计分，治疗与放归继续累加；极危物种的一次完整救助收益最高。
          </p>
        </article>

        <article className="card rescue-workbench">
          <h2>救助工作台</h2>
          <div className="field-row">
            <label className="field grow">
              救助物种
              <select value={speciesCode} onChange={(event) => setSpeciesCode(event.target.value)}>
                {SPECIES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.names.zh} · {item.iucn}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              IUCN
              <input value={selectedSpecies.iucn} readOnly />
            </label>
          </div>
          <p className="muted small">
            当前选择：{selectedSpecies.names.zh} · {saleStatus(selectedSpecies).note}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runAction('sim_rescue_intake', {
                species: selectedSpecies.code,
                iucn: selectedSpecies.iucn,
              })
            }
          >
            接收一只受伤的{selectedSpecies.names.zh}
          </button>
          <p className="muted small">
            流程：接收（健康度 40）→ 治疗（每次 +28，最高 100）→ 健康度 ≥ 70 即可放归。
          </p>
        </article>
      </div>

      <div className="protection-grid">
        <article className="card">
          <h2>进行中的救助 · {activeCases.length}</h2>
          {activeCases.length === 0 ? (
            <p className="muted small">暂无需要照料的个体。</p>
          ) : (
            <ul className="rescue-list">
              {activeCases.map((item) => {
                const species = findSpecies(item.speciesCode);
                return (
                  <li key={item.id}>
                    <header>
                      <strong>{species.names.zh}</strong>
                      <span className={`iucn iucn-${item.iucn.toLowerCase()}`}>
                        {item.iucn} · {IUCN_LABELS[item.iucn] ?? item.iucn}
                      </span>
                      <em>{STAGE_LABELS[item.stage] ?? item.stage}</em>
                    </header>
                    <div className="bar health-bar">
                      <div className="bar-fill" style={{ width: `${item.health}%` }} />
                    </div>
                    <p className="muted small">
                      健康度 {item.health.toFixed(0)} · 接收于 {formatTime(item.createdAt)}
                    </p>
                    <div className="rescue-actions">
                      <button
                        type="button"
                        className="ghost"
                        disabled={busy || item.health >= 100}
                        onClick={() => void runAction('sim_rescue_treat', { id: item.id })}
                      >
                        治疗
                      </button>
                      <button
                        type="button"
                        disabled={busy || item.health < 70}
                        onClick={() => void runAction('sim_rescue_release', { id: item.id })}
                      >
                        放归自然
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        <article className="card">
          <h2>放归记录 · {releasedCases.length}</h2>
          {releasedCases.length === 0 ? (
            <p className="muted small">成功放归后会在这里留下记录。</p>
          ) : (
            <ul className="rescue-list released">
              {releasedCases.map((item) => {
                const species = findSpecies(item.speciesCode);
                return (
                  <li key={item.id}>
                    <header>
                      <strong>{species.names.zh}</strong>
                      <span className={`iucn iucn-${item.iucn.toLowerCase()}`}>{item.iucn}</span>
                      <em>{STAGE_LABELS[item.stage] ?? item.stage}</em>
                    </header>
                    <p className="muted small">放归于 {formatTime(item.updatedAt)}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </div>

      <article className="card trade-policy">
        <h2>交易合规名录</h2>
        <p className="muted small">
          共 {SPECIES.length} 种：禁止交易 {grouped.ban.length} 种 · 保育繁育{' '}
          {grouped.strict.length} 种 · 凭证交易 {grouped.permit.length} 种 · 可交易{' '}
          {grouped.free.length} 种。野生来源个体在任何等级下都不允许买卖。
        </p>
        <div className="policy-grid">
          {(
            [
              ['ban', '禁止交易 / 仅作档案', grouped.ban],
              ['strict', '保育繁育', grouped.strict],
              ['permit', '凭证交易', grouped.permit],
              ['free', '可交易', grouped.free],
            ] as const
          ).map(([tone, label, rows]) => (
            <div key={tone} className={`policy-column tone-${tone}`}>
              <h3>
                {label} <span>{rows.length}</span>
              </h3>
              <ul>
                {rows.map(({ species, status }) => (
                  <li key={species.code} title={status.note}>
                    <span>{species.names.zh}</span>
                    <em>{species.isExtinct ? 'EX' : species.iucn}</em>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </article>
    </section>
  );
}
