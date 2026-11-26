/** 饲养员执照 / 经验 / 每日科普的前端类型与规则镜像（与 sim-core keeper.rs 对齐）。 */

export interface KeeperDaily {
  date: string;
  index: number;
  tip: string;
  total: number;
}

export interface KeeperView {
  licenseLevel: number;
  examBest: number;
  examAttempts: number;
  lastExamAt: number;
  xp: number;
  xpLevel: { rank: number; title: string };
  breakdown: {
    day: number;
    sales: number;
    hatches: number;
    realLogs: number;
    protection: number;
  };
  daily: KeeperDaily;
}

export interface LicenseGate {
  level: number;
  xp: number;
  title: string;
  costPercent: number;
}

export interface ExamQuestion {
  id: number;
  prompt: string;
  options: string[];
}

export interface ExamReply {
  result: { correct: number; total: number; score: number; passed: boolean };
  review: {
    id: number;
    chosen: number | null;
    answer: number;
    correct: boolean;
    explain: string;
  }[];
  keeper: KeeperView;
}

const THREATENED = ['CR', 'EN', 'VU'];

/** 保护物种的饲养准入门槛；与 Rust 侧 license_gate 保持一致。 */
export function licenseGate(iucn: string, tradePolicy: string): LicenseGate | null {
  const protectedSpecies =
    ['prohibited', 'banned', 'restricted'].includes(tradePolicy) ||
    THREATENED.includes(iucn) ||
    ['EX', 'EW'].includes(iucn);
  if (!protectedSpecies) return null;

  if (['CR', 'EX', 'EW'].includes(iucn)) {
    return { level: 3, xp: 600, title: '动物保护饲养员执照 · 高级', costPercent: 200 };
  }
  if (iucn === 'EN') {
    return { level: 2, xp: 300, title: '动物保护饲养员执照 · 中级', costPercent: 200 };
  }
  if (iucn === 'VU') {
    return { level: 1, xp: 150, title: '动物保护饲养员执照 · 初级', costPercent: 200 };
  }
  return { level: 1, xp: 80, title: '动物保护饲养员执照 · 初级', costPercent: 200 };
}

/** 列出尚未满足的准入条件。 */
export function gateMissing(
  gate: LicenseGate | null,
  keeper: KeeperView | null,
  cash: number,
  cost: number,
): string[] {
  if (!gate) return [];
  const missing: string[] = [];
  if ((keeper?.licenseLevel ?? 0) < gate.level) {
    missing.push(`${gate.title}（当前 Lv.${keeper?.licenseLevel ?? 0}）`);
  }
  if ((keeper?.xp ?? 0) < gate.xp) {
    missing.push(`养龟经验 ${gate.xp}（当前 ${keeper?.xp ?? 0}）`);
  }
  if (cash < cost) {
    missing.push(`金币 ${cost}（当前 ${cash}）`);
  }
  return missing;
}
