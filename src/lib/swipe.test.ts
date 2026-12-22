import { describe, expect, it } from 'vitest';
import { rowSwipeAction, rowSwipeOffset, rowSwipeThreshold, stepIndex, swipeOffset, swipeStep, drawerOffset, drawerSettle } from './swipe';

describe('swipeStep', () => {
  it('moves to the next photo on a long swipe left and the previous on a swipe right', () => {
    expect(swipeStep(-120, 5, 600, 400)).toBe(1);
    expect(swipeStep(120, -5, 600, 400)).toBe(-1);
  });
  it('ignores short, slow drags', () => {
    expect(swipeStep(-60, 0, 800, 400)).toBe(0); // under a fifth of 400 and slow
    expect(swipeStep(-20, 0, 10, 400)).toBe(0); // tiny, even if fast
  });
  it('accepts a quick flick even if short', () => {
    expect(swipeStep(-60, 0, 80, 400)).toBe(1);
  });
  it('needs at least 50 px on narrow screens', () => {
    expect(swipeStep(-45, 0, 900, 150)).toBe(0);
    expect(swipeStep(-50, 0, 900, 150)).toBe(1);
  });
  it('ignores mostly vertical movement', () => {
    expect(swipeStep(-120, 200, 300, 400)).toBe(0);
  });
});

describe('swipeOffset and stepIndex', () => {
  it('resists dragging past either end', () => {
    expect(swipeOffset(80, 0, 3)).toBe(20);
    expect(swipeOffset(-80, 2, 3)).toBe(-20);
    expect(swipeOffset(-80, 0, 3)).toBe(-80);
    expect(swipeOffset(80, 0, 1)).toBe(20);
  });
  it('does not wrap around', () => {
    expect(stepIndex(0, -1, 3)).toBe(0);
    expect(stepIndex(2, 1, 3)).toBe(2);
    expect(stepIndex(1, 1, 3)).toBe(2);
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
});

describe('row swipes', () => {
  it('acts once dragged about a third of the row (at most 120 px)', () => {
    expect(rowSwipeThreshold(390)).toBe(117);
    expect(rowSwipeThreshold(800)).toBe(120);
    expect(rowSwipeThreshold(150)).toBe(60);
    expect(rowSwipeAction(100, 390, true)).toBe(null);
    expect(rowSwipeAction(120, 390, true)).toBe('complete');
    expect(rowSwipeAction(-120, 390, true)).toBe('reschedule');
  });
  it('does nothing to the left when rescheduling is not offered, and resists', () => {
    expect(rowSwipeAction(-300, 390, false)).toBe(null);
    expect(rowSwipeOffset(-200, 390, false)).toBe(-50);
    expect(rowSwipeOffset(500, 390, true)).toBe(390);
  });
});

describe('drawer swipe', () => {
  it('follows the finger between closed and open', () => {
    expect(drawerOffset(0, 280, false)).toBe(-280);
    expect(drawerOffset(100, 280, false)).toBe(-180);
    expect(drawerOffset(400, 280, false)).toBe(0); // no further than open
    expect(drawerOffset(-50, 280, false)).toBe(-280);
    expect(drawerOffset(-100, 280, true)).toBe(-100);
    expect(drawerOffset(50, 280, true)).toBe(0);
    expect(drawerOffset(-400, 280, true)).toBe(-280);
  });

  it('settles past halfway, or by a flick', () => {
    expect(drawerSettle(160, 600, 280, false)).toBe(true); // slow, past halfway
    expect(drawerSettle(100, 600, 280, false)).toBe(false); // slow, not far enough
    expect(drawerSettle(60, 80, 280, false)).toBe(true); // a quick flick open
    expect(drawerSettle(-60, 80, 280, true)).toBe(false); // a quick flick closed
    expect(drawerSettle(-100, 600, 280, true)).toBe(true); // slow, stays open
    expect(drawerSettle(-180, 600, 280, true)).toBe(false);
    expect(drawerSettle(10, 5, 280, false)).toBe(false); // a twitch isn't a flick
  });
});

describe('row swipes on notes', () => {
  it('neither completes nor reschedules, and gives way only a little', () => {
    expect(rowSwipeAction(200, 390, false, false)).toBeNull();
    expect(rowSwipeAction(-200, 390, false, false)).toBeNull();
    expect(rowSwipeOffset(200, 390, false, false)).toBe(50);
    expect(rowSwipeOffset(-200, 390, false, false)).toBe(-50);
    expect(rowSwipeAction(200, 390, true)).toBe('complete'); // ordinary tasks unchanged
  });
});
