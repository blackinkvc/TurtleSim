import { describe, expect, it } from 'vitest';
import { antialiasFor, dprFor, shadowsFor } from './quality';

describe('quality tiers', () => {
  it('caps device pixel ratio per tier', () => {
    expect(dprFor('high')).toEqual([1, 2]);
    expect(dprFor('medium')).toEqual([1, 1.5]);
    expect(dprFor('low')).toEqual([1, 1]);
  });

  it('disables shadows and antialias only on low', () => {
    expect(shadowsFor('high')).toBe(true);
    expect(shadowsFor('medium')).toBe(true);
    expect(shadowsFor('low')).toBe(false);
    expect(antialiasFor('low')).toBe(false);
    expect(antialiasFor('high')).toBe(true);
  });
});
