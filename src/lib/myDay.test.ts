import { describe, expect, it } from 'vitest';
import { inMyDay, myDaySuggestions } from './myDay';
import type { TaskEntity } from './types';

const today = '2026-12-20';
let n = 0;
const task = (title: string, extra: Partial<TaskEntity> = {}): TaskEntity => ({
  type: 'task',
  id: title,
  listId: 'l',
  title,
  notes: '',
  due: null,
  dueTime: null,
  done: false,
  doneAt: null,
  createdAt: ++n,
  updatedAt: n,
  ...extra,
});

describe('My Day', () => {
  it('a task is in My Day only on the day it was added', () => {
    expect(inMyDay({ myDay: today }, today)).toBe(true);
    expect(inMyDay({ myDay: '2026-12-19' }, today)).toBe(false);
    expect(inMyDay({}, today)).toBe(false);
  });

  it('suggests leftovers, overdue, due today, flagged and coming up, each task once', () => {
    const tasks = [
      task('yesterday', { myDay: '2026-12-19' }),
      task('last week', { myDay: '2026-12-13' }),
      task('overdue', { due: '2026-12-18' }),
      task('overdue and flagged', { due: '2026-12-17', important: true }),
      task('today', { due: today }),
      task('flagged', { important: true }),
      task('in 3 days', { due: '2026-12-23' }),
      task('in 4 days', { due: '2026-12-24' }),
      task('already in', { due: today, myDay: today }),
      task('done', { due: today, done: true, doneAt: 1 }),
      task('plain'),
    ];
    expect(myDaySuggestions(tasks, today).map((g) => [g.title, g.tasks.map((t) => t.title)])).toEqual([
      ['From an earlier My Day', ['yesterday', 'last week']],
      ['Overdue', ['overdue and flagged', 'overdue']],
      ['Due today', ['today']],
      ['Flagged', ['flagged']],
      ['Coming up', ['in 3 days']],
    ]);
  });

  it('has nothing to suggest for an empty list', () => {
    expect(myDaySuggestions([task('plain')], today)).toEqual([]);
  });
});
