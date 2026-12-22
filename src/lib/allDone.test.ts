import { describe, expect, it } from 'vitest';
import { doneTodayIn, shouldCelebrate } from './allDone';
import type { TaskEntity } from './types';

const NOW = new Date(2026, 11, 20, 15, 0).getTime();
const task = (fields: Partial<TaskEntity>) => ({ id: 'x', type: 'task', title: 'x', done: false, due: null, dueTime: null, ...fields }) as TaskEntity;

describe('All done', () => {
  it('finds what was completed today in My Day and in Today', () => {
    const tasks = [
      task({ id: 'a', done: true, doneAt: NOW - 1000, myDay: '2026-12-20' }),
      task({ id: 'b', done: true, doneAt: NOW - 1000, due: '2026-12-19' }), // was overdue
      task({ id: 'c', done: true, doneAt: NOW - 1000, due: '2026-12-21' }), // not due yet
      task({ id: 'd', done: true, doneAt: NOW - 86_400_000, due: '2026-12-18', myDay: '2026-12-20' }), // yesterday
      task({ id: 'e', due: '2026-12-20', myDay: '2026-12-20' }), // still open
    ];
    expect(doneTodayIn('myday', tasks, NOW).map((t) => t.id)).toEqual(['a']);
    expect(doneTodayIn('today', tasks, NOW).map((t) => t.id)).toEqual(['b']);
  });

  it('celebrates only when the last open task was just completed', () => {
    const justNow = [task({ done: true, doneAt: NOW - 500 })];
    const earlier = [task({ done: true, doneAt: NOW - 60_000 })];
    expect(shouldCelebrate({ view: 'today', open: 1 }, { view: 'today', open: 0 }, justNow, NOW)).toBe(true);
    // some left, or none to begin with, or a different view, or nothing completed just now (moved away)
    expect(shouldCelebrate({ view: 'today', open: 2 }, { view: 'today', open: 1 }, justNow, NOW)).toBe(false);
    expect(shouldCelebrate({ view: 'today', open: 0 }, { view: 'today', open: 0 }, justNow, NOW)).toBe(false);
    expect(shouldCelebrate({ view: 'myday', open: 1 }, { view: 'today', open: 0 }, justNow, NOW)).toBe(false);
    expect(shouldCelebrate({ view: 'today', open: 1 }, { view: 'today', open: 0 }, earlier, NOW)).toBe(false);
    expect(shouldCelebrate(null, { view: 'today', open: 0 }, justNow, NOW)).toBe(false);
  });
});
