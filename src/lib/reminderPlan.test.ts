import { describe, expect, it } from 'vitest';
import { alertAt, planReminders, reminderAt, type ServerReminder, type Wanted } from './reminderPlan';
import type { TaskEntity } from './types';

const NOW = new Date(2026, 0, 10, 12, 0).getTime();
const at = (h: number, day = 10) => new Date(2026, 0, day, h, 0).getTime();

const task = (id: string, updatedAt: number, fields: Partial<TaskEntity> = {}) =>
  ({ id, type: 'task', updatedAt, done: false, due: '2026-01-10', dueTime: '17:00', ...fields }) as TaskEntity;
const want = (t: TaskEntity): Wanted => ({ rid: `r-${t.id}`, task: t, at: reminderAt(t, NOW) });
const row = (rid: string, sub: string, when: number, ver: number): ServerReminder => ({ rid, sub, at: when, ver });

describe('reminderAt', () => {
  it('only open tasks with a due date and time, in the future and within a year', () => {
    expect(reminderAt(task('a', 1), NOW)).toBe(at(17));
    expect(reminderAt(task('a', 1, { dueTime: null }), NOW)).toBeNull();
    expect(reminderAt(task('a', 1, { done: true }), NOW)).toBeNull();
    expect(reminderAt(task('a', 1, { trashedAt: NOW - 1 }), NOW)).toBeNull(); // in the Trash
    expect(reminderAt(task('a', 1, { dueTime: '09:00' }), NOW)).toBeNull(); // already past
    expect(reminderAt(task('a', 1, { due: '2027-06-01' }), NOW)).toBeNull(); // too far ahead
  });

  it('a snooze moves the reminder, until the due date or time changes', () => {
    const snoozed = { until: at(18), due: '2026-01-10 09:00' };
    // due this morning, snoozed until 6 pm: reminds again then
    expect(reminderAt(task('a', 1, { dueTime: '09:00', snoozed }), NOW)).toBe(at(18));
    expect(alertAt(task('a', 1, { dueTime: '09:00', snoozed }))).toBe(at(18));
    // the time was changed (or a repeat moved on) since: the snooze no longer applies
    expect(reminderAt(task('a', 1, { dueTime: '17:00', snoozed }), NOW)).toBe(at(17));
    expect(reminderAt(task('a', 1, { due: '2026-01-11', dueTime: '09:00', snoozed }), NOW)).toBe(at(9, 11));
    // done, or no time any more
    expect(reminderAt(task('a', 1, { dueTime: '09:00', snoozed, done: true }), NOW)).toBeNull();
    expect(alertAt(task('a', 1, { dueTime: null, snoozed }))).toBeNull();
    // a snooze that has passed is like a due time that has passed
    expect(reminderAt(task('a', 1, { dueTime: '09:00', snoozed: { ...snoozed, until: at(11) } }), NOW)).toBeNull();
  });
});

describe('planReminders', () => {
  it('uploads a new reminder for every device', () => {
    const plan = planReminders([want(task('a', 5))], ['phone', 'pc'], [], NOW);
    expect(plan.put.map((p) => [p.rid, p.sub, p.at, p.ver])).toEqual([
      ['r-a', 'phone', at(17), 5],
      ['r-a', 'pc', at(17), 5],
    ]);
    expect(plan.del).toEqual([]);
  });

  it('leaves an up-to-date reminder alone', () => {
    const plan = planReminders([want(task('a', 5))], ['phone'], [row('r-a', 'phone', at(17), 5)], NOW);
    expect(plan).toEqual({ put: [], del: [] });
  });

  it('replaces it when the task changed (new time, or a new title in the message)', () => {
    const moved = planReminders([want(task('a', 6, { dueTime: '18:00' }))], ['phone'], [row('r-a', 'phone', at(17), 5)], NOW);
    expect(moved.put.map((p) => [p.at, p.ver])).toEqual([[at(18), 6]]);
    const renamed = planReminders([want(task('a', 6))], ['phone'], [row('r-a', 'phone', at(17), 5)], NOW);
    expect(renamed.put).toHaveLength(1);
  });

  it('removes it when the task is done or loses its time', () => {
    const rows = [row('r-a', 'phone', at(17), 5), row('r-b', 'phone', at(17), 5)];
    const plan = planReminders([want(task('a', 6, { done: true })), want(task('b', 6, { dueTime: null }))], ['phone'], rows, NOW);
    expect(plan.del).toEqual([
      { rid: 'r-a', sub: 'phone', ver: 6 },
      { rid: 'r-b', sub: 'phone', ver: 6 },
    ]);
  });

  it("doesn't touch a reminder made from a newer version on another device", () => {
    const newer = [row('r-a', 'phone', at(18), 9)];
    expect(planReminders([want(task('a', 5))], ['phone'], newer, NOW)).toEqual({ put: [], del: [] });
    expect(planReminders([want(task('a', 5, { done: true }))], ['phone'], newer, NOW)).toEqual({ put: [], del: [] });
  });

  it("leaves rows for tasks it doesn't know, and rows already due (being sent)", () => {
    const rows = [row('r-other', 'phone', at(17), 1), row('r-a', 'phone', at(11), 5)];
    expect(planReminders([want(task('a', 6, { dueTime: '11:00' }))], ['phone'], rows, NOW)).toEqual({ put: [], del: [] });
  });
});
