import { describe, expect, it } from 'vitest';
import { SPECIES } from '../data/species';
import {
  carapaceLengthCm,
  growthSizeRatio,
  hasSpeciesLook,
  lookOf,
  STAGE_PROFILES,
  STAGES,
  stageCarapaceCm,
  stageForGrowth,
  worldScaleFor,
} from './speciesAppearance';

describe('物种外观表', () => {
  it('40 个物种都有独立外观', () => {
    expect(SPECIES).toHaveLength(40);
    for (const species of SPECIES) {
      expect(hasSpeciesLook(species.code), species.code).toBe(true);
      const look = lookOf(species.code, species.model.rig);
      expect(look.code).toBe(species.code);
      expect(look.palette.plateA).toMatch(/^#/);
      expect(look.shellLength).toBeGreaterThan(0);
    }
  });

  it('覆盖全部 rig 类型', () => {
    const rigs = new Set(SPECIES.map((species) => lookOf(species.code, species.model.rig).rig));
    for (const rig of ['aquatic', 'semi', 'terrestrial', 'sea', 'softshell', 'box', 'mud', 'tortoise', 'fossil']) {
      expect(rigs.has(rig as never), rig).toBe(true);
    }
  });

  it('未知物种回退到 rig 预设', () => {
    const look = lookOf('not_a_turtle', 'sea_v1');
    expect(look.rig).toBe('sea');
    expect(look.limb).toBe('flipper');
  });
});

describe('生命阶段与体长', () => {
  it('四阶段体长依次不减且幼体最小', () => {
    const ranges = STAGES.map((stage) => stageCarapaceCm([20, 30], stage));
    expect(ranges[0]).toBeLessThan(ranges[1]);
    expect(ranges[1]).toBeLessThan(ranges[2]);
    expect(ranges[2]).toBeLessThanOrEqual(ranges[3]);
  });

  it('成长度按阶段切换', () => {
    expect(stageForGrowth(0)).toBe('hatchling');
    expect(stageForGrowth(14)).toBe('hatchling');
    expect(stageForGrowth(15)).toBe('juvenile');
    expect(stageForGrowth(59)).toBe('juvenile');
    expect(stageForGrowth(60)).toBe('adult');
    expect(stageForGrowth(91)).toBe('adult');
    expect(stageForGrowth(92)).toBe('senior');
    expect(stageForGrowth(100)).toBe('senior');
  });

  it('成长度越高体长越大且不超过成体', () => {
    let previous = -1;
    for (let growth = 0; growth <= 100; growth += 5) {
      const cm = carapaceLengthCm([20, 30], growth);
      expect(cm).toBeGreaterThan(previous);
      previous = cm;
    }
    expect(carapaceLengthCm([20, 30], 100)).toBeCloseTo(25, 5);
    expect(growthSizeRatio(0)).toBeCloseTo(0.2, 5);
    expect(growthSizeRatio(100)).toBeCloseTo(1, 5);
  });

  it('世界缩放随体长单调递增', () => {
    const small = worldScaleFor(10, 0.37);
    const large = worldScaleFor(40, 0.37);
    expect(large).toBeGreaterThan(small);
    expect(worldScaleFor(0.1, 0.37)).toBeGreaterThanOrEqual(0.16);
  });

  it('老年阶段甲面褪色', () => {
    expect(STAGE_PROFILES.senior.fade).toBeGreaterThan(STAGE_PROFILES.adult.fade);
    expect(STAGE_PROFILES.hatchling.headScale).toBeGreaterThan(STAGE_PROFILES.adult.headScale);
  });
});
