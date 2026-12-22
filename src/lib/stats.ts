/**
 * The Stats view's numbers (pure, tested), all worked out on the device from completed tasks:
 * completions per period, per day and per list, how many dated tasks were done on time, the run of
 * days with something done, and streaks for repeating tasks (from their completed copies, which
 * keep the occurrence's due date; see store.setDone).
 */
import { addDays, localDate } from './dates';
import { readRepeat } from './repeat';
import type { ListEntity, TaskEntity } from './types';

export type Period = 'week' | 'month';

/** Local dates, both ends included. */
export interface Range {
  start: string;
  end: string;
}

/** A streak survives a repeating task done up to this many days after its date. */
export const GRACE_DAYS = 1;

const parse = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** The day a task was completed, in local time. */
export function doneDay(t: Pick<TaskEntity, 'doneAt'>): string | null {
  return t.doneAt ? localDate(new Date(t.doneAt)) : null;
}

/** The week (Monday to Sunday) or calendar month `offset` periods from the one holding today (0 = this one, -1 = the last). */
export function periodRange(period: Period, offset: number, today: string): Range {
  const d = parse(today);
  if (period === 'week') {
    const start = addDays(today, -((d.getDay() + 6) % 7) + 7 * offset);
    return { start, end: addDays(start, 6) };
  }
  const first = new Date(d.getFullYear(), d.getMonth() + offset, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  return { start: localDate(first), end: localDate(last) };
}

const within = (day: string | null, r: Range) => !!day && day >= r.start && day <= r.end;

/** Tasks completed in the range, the latest first. */
export function completedIn(tasks: TaskEntity[], range: Range): TaskEntity[] {
  return tasks.filter((t) => t.done && within(doneDay(t), range)).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
}

/** Bars for the chart: one per day in a week, one per 7 days (from the 1st) in a month. */
export function doneBars(done: TaskEntity[], period: Period, range: Range): { date: string; count: number }[] {
  const step = period === 'week' ? 1 : 7;
  const bars: { date: string; count: number }[] = [];
  for (let date = range.start; date <= range.end; date = addDays(date, step)) bars.push({ date, count: 0 });
  for (const t of done) {
    const day = doneDay(t);
    if (!within(day, range)) continue;
    let i = bars.length - 1;
    while (i > 0 && bars[i].date > day!) i--;
    bars[i].count++;
  }
  return bars;
}

/** How many completions came from each list, the most first. A deleted list keeps its id with no list. */
export function byList(done: TaskEntity[], lists: ListEntity[]): { listId: string; list: ListEntity | null; count: number }[] {
  const counts = new Map<string, number>();
  for (const t of done) counts.set(t.listId, (counts.get(t.listId) ?? 0) + 1);
  const named = new Map(lists.map((l) => [l.id, l]));
  return [...counts]
    .map(([listId, count]) => ({ listId, list: named.get(listId) ?? null, count }))
    .sort((a, b) => b.count - a.count || (a.list?.name ?? '').localeCompare(b.list?.name ?? ''));
}

/** Of the completed tasks that had a due date, how many were done on or before it (rate 0–1, null with none). */
export function onTime(done: TaskEntity[]): { rate: number | null; of: number } {
  const dated = done.filter((t) => t.due && doneDay(t));
  const ok = dated.filter((t) => doneDay(t)! <= t.due!).length;
  return { rate: dated.length ? ok / dated.length : null, of: dated.length };
}

/** Days in a row with at least one task completed, up to today (or yesterday, while today has none yet). */
export function dayStreak(tasks: TaskEntity[], today: string): number {
  const days = new Set(tasks.filter((t) => t.done).map(doneDay));
  let day = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export interface RepeatStreak {
  task: TaskEntity;
  /** Occurrences in a row done within the grace day, up to now (0 once the next one is late). */
  current: number;
  best: number;
  /** The date of the last occurrence done late (or now overdue), or null when none was. */
  lastMiss: string | null;
}

/** Streaks for repeating tasks that have been completed at least once, the longest current run first. */
export function repeatStreaks(tasks: TaskEntity[], today: string): RepeatStreak[] {
  const copies = new Map<string, TaskEntity[]>();
  for (const t of tasks) {
    if (t.repeatOf && t.done && t.doneAt) copies.set(t.repeatOf, [...(copies.get(t.repeatOf) ?? []), t]);
  }
  const out: RepeatStreak[] = [];
  for (const task of tasks) {
    const history = copies.get(task.id);
    if (!history || task.done || task.trashedAt || !readRepeat(task.repeat)) continue;
    history.sort((a, b) => a.doneAt! - b.doneAt!);
    let run = 0;
    let best = 0;
    let lastMiss: string | null = null;
    for (const c of history) {
      if (!c.due || doneDay(c)! <= addDays(c.due, GRACE_DAYS)) run++;
      else {
        run = 0;
        lastMiss = c.due;
      }
      best = Math.max(best, run);
    }
    // the next occurrence is already past its grace day: the run has ended
    if (task.due && addDays(task.due, GRACE_DAYS) < today) {
      run = 0;
      lastMiss = task.due;
    }
    out.push({ task, current: run, best, lastMiss });
  }
  return out.sort((a, b) => b.current - a.current || b.best - a.best || a.task.title.localeCompare(b.task.title));
}
