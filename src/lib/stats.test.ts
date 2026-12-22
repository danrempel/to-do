import { describe, expect, it } from 'vitest';
import { byList, completedIn, dayStreak, doneBars, onTime, periodRange, repeatStreaks } from './stats';
import type { ListEntity, TaskEntity } from './types';

// noon local time on a date, so the local day never shifts
const at = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
};
let n = 0;
const task = (patch: Partial<TaskEntity> = {}): TaskEntity => ({
  id: `t${n++}`,
  type: 'task',
  listId: 'L',
  title: 'x',
  notes: '',
  due: null,
  dueTime: null,
  done: false,
  doneAt: null,
  createdAt: 1,
  updatedAt: 1,
  ...patch,
});
const done = (date: string, patch: Partial<TaskEntity> = {}) => task({ done: true, doneAt: at(date), ...patch });

describe('periodRange', () => {
  it('runs weeks Monday to Sunday', () => {
    // 2026-12-21 is a Monday, 2026-12-27 a Sunday
    expect(periodRange('week', 0, '2026-12-21')).toEqual({ start: '2026-12-21', end: '2026-12-27' });
    expect(periodRange('week', 0, '2026-12-27')).toEqual({ start: '2026-12-21', end: '2026-12-27' });
    expect(periodRange('week', -1, '2026-12-23')).toEqual({ start: '2026-12-14', end: '2026-12-20' });
  });

  it('runs calendar months, across years', () => {
    expect(periodRange('month', 0, '2026-02-10')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(periodRange('month', -1, '2026-01-31')).toEqual({ start: '2025-12-01', end: '2025-12-31' });
  });
});

describe('completions', () => {
  const week = periodRange('week', 0, '2026-12-21');
  const tasks = [done('2026-12-21'), done('2026-12-21'), done('2026-12-23', { listId: 'W' }), done('2026-12-28'), task()];

  it('picks those in the range, latest first', () => {
    const got = completedIn(tasks, week);
    expect(got.map((t) => t.doneAt)).toEqual([at('2026-12-23'), at('2026-12-21'), at('2026-12-21')]);
  });

  it('counts per day in a week and per 7 days in a month', () => {
    expect(doneBars(tasks, 'week', week).map((b) => b.count)).toEqual([2, 0, 1, 0, 0, 0, 0]);
    const month = periodRange('month', 0, '2026-12-21');
    const bars = doneBars(tasks, 'month', month);
    expect(bars.map((b) => b.date)).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29']);
    expect(bars.map((b) => b.count)).toEqual([0, 0, 2, 2, 0]);
  });

  it('counts per list, the most first', () => {
    const lists = [{ id: 'L', name: 'Home' }, { id: 'W', name: 'Work' }] as ListEntity[];
    expect(byList(completedIn(tasks, week), lists).map((r) => [r.list?.name, r.count])).toEqual([
      ['Home', 2],
      ['Work', 1],
    ]);
  });

  it('works out the on-time rate from dated tasks only', () => {
    expect(onTime([done('2026-12-21', { due: '2026-12-21' }), done('2026-12-22', { due: '2026-12-21' }), done('2026-12-22')])).toEqual({
      rate: 0.5,
      of: 2,
    });
    expect(onTime([done('2026-12-22')])).toEqual({ rate: null, of: 0 });
  });
});

describe('dayStreak', () => {
  const tasks = [done('2026-12-18'), done('2026-12-19'), done('2026-12-20')];
  it('counts days in a row up to today', () => {
    expect(dayStreak([...tasks, done('2026-12-21')], '2026-12-21')).toBe(4);
  });
  it("keeps going while today has nothing yet", () => {
    expect(dayStreak(tasks, '2026-12-21')).toBe(3);
  });
  it('ends after a day with nothing', () => {
    expect(dayStreak(tasks, '2026-12-22')).toBe(0);
  });
});

describe('repeatStreaks', () => {
  const weekly = { unit: 'week' as const, every: 1 };
  const copy = (of: string, due: string, doneOn: string) => done(doneOn, { repeatOf: of, due });

  it('counts occurrences in a row, allowing one day late', () => {
    const t = task({ id: 'R', repeat: weekly, due: '2026-12-28' });
    const tasks = [t, copy('R', '2026-11-30', '2026-12-02'), copy('R', '2026-12-07', '2026-12-07'), copy('R', '2026-12-14', '2026-12-15'), copy('R', '2026-12-21', '2026-12-21')];
    const [s] = repeatStreaks(tasks, '2026-12-22');
    expect(s).toMatchObject({ current: 3, best: 3, lastMiss: '2026-11-30' });
  });

  it('keeps the best run after a miss', () => {
    const t = task({ id: 'R', repeat: weekly, due: '2026-12-28' });
    const tasks = [t, copy('R', '2026-11-30', '2026-11-30'), copy('R', '2026-12-07', '2026-12-07'), copy('R', '2026-12-14', '2026-12-20'), copy('R', '2026-12-21', '2026-12-21')];
    expect(repeatStreaks(tasks, '2026-12-22')[0]).toMatchObject({ current: 1, best: 2, lastMiss: '2026-12-14' });
  });

  it('ends the run once the next occurrence is past its grace day', () => {
    const t = task({ id: 'R', repeat: weekly, due: '2026-12-14' });
    const tasks = [t, copy('R', '2026-12-07', '2026-12-07')];
    expect(repeatStreaks(tasks, '2026-12-15')[0].current).toBe(1); // a day late is still fine
    expect(repeatStreaks(tasks, '2026-12-16')[0]).toMatchObject({ current: 0, best: 1, lastMiss: '2026-12-14' });
  });

  it('leaves out tasks never completed, no longer repeating, or in the Trash', () => {
    const tasks = [
      task({ id: 'A', repeat: weekly, due: '2026-12-28' }),
      task({ id: 'B', due: '2026-12-28' }),
      task({ id: 'C', repeat: weekly, due: '2026-12-28', trashedAt: 5 }),
      copy('B', '2026-12-21', '2026-12-21'),
      copy('C', '2026-12-21', '2026-12-21'),
    ];
    expect(repeatStreaks(tasks, '2026-12-22')).toEqual([]);
  });
});
