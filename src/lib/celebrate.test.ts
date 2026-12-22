import { describe, expect, it } from 'vitest';
import { CELEBRATIONS, CELEBRATION_MS, CELEBRATION_NAMES, DONE_DELAY, JRPG_MOVES, isJrpgMove, pickCelebration } from './celebrate';

describe('pickCelebration', () => {
  it('can pick any of them the first time', () => {
    const seen = new Set(CELEBRATIONS.map((_, i) => pickCelebration((i + 0.5) / CELEBRATIONS.length, null)));
    expect([...seen].sort()).toEqual([...CELEBRATIONS].sort());
  });

  it('never picks the last one again', () => {
    for (const last of CELEBRATIONS) {
      for (let r = 0; r < 1; r += 0.05) expect(pickCelebration(r, last)).not.toBe(last);
    }
  });

  it('stays in range at the edges', () => {
    expect(CELEBRATIONS).toContain(pickCelebration(0, null));
    expect(CELEBRATIONS).toContain(pickCelebration(0.999999, 'xstrike'));
    expect(CELEBRATIONS).toContain(pickCelebration(1, 'confetti'));
  });

  it('shows "All done" before each layer goes away', () => {
    for (const c of CELEBRATIONS) expect(DONE_DELAY[c] * 1000).toBeLessThan(CELEBRATION_MS[c]);
  });

  it('names every one for Settings', () => {
    for (const c of CELEBRATIONS) expect(CELEBRATION_NAMES[c]).toBeTruthy();
  });

  it('includes every sprite move, and tells them apart from the others', () => {
    for (const m of JRPG_MOVES) expect(CELEBRATIONS).toContain(m);
    expect(CELEBRATIONS.filter(isJrpgMove)).toEqual([...JRPG_MOVES]);
    expect(isJrpgMove('suplex')).toBe(false);
  });
});
