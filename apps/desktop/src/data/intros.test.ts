import { describe, expect, it } from 'vitest';
import { CLADES } from './evolution';
import { distributionText, introOf } from './intros';
import { SPECIES } from './species';

describe('物种内容完整性', () => {
  it('至少收录 40 种，且每种都有介绍与分布', () => {
    expect(SPECIES.length).toBeGreaterThanOrEqual(40);
    for (const species of SPECIES) {
      expect(introOf(species).length).toBeGreaterThan(8);
      expect(distributionText(species)).not.toBe('分布资料待补充');
    }
  });

  it('演化图谱覆盖全部物种且不重复', () => {
    const claded = CLADES.flatMap((clade) => clade.species);
    expect(new Set(claded).size).toBe(claded.length);
    expect(claded.length).toBe(SPECIES.length);
    const codes = new Set(SPECIES.map((species) => species.code));
    for (const code of claded) {
      expect(codes.has(code)).toBe(true);
    }
  });

  it('史前物种标记为灭绝且不可交易', () => {
    const prehistoric = SPECIES.filter((species) => species.era === 'prehistoric');
    expect(prehistoric.length).toBeGreaterThanOrEqual(12);
    for (const species of prehistoric) {
      expect(species.isExtinct).toBe(true);
      expect(species.tradePolicy).toBe('prohibited');
    }
  });
});
