/**
 * The "All done" moment in My Day and Today (pure, tested): a small celebration when completing
 * the last open task there, and a friendlier empty view for the rest of the day.
 */
import type { TaskEntity } from './types';
import { localDate } from './dates';
import { inMyDay } from './myDay';

/** Celebrate only right after a completion, not after moving or rescheduling the last task away. */
export const RECENT_MS = 5000;

export type DayView = 'myday' | 'today';

/** The tasks completed today that belong to the view (repeating tasks' completed copies included). */
export function doneTodayIn(view: DayView, tasks: TaskEntity[], now: number): TaskEntity[] {
  const today = localDate(new Date(now));
  return tasks.filter(
    (t) =>
      t.done &&
      t.doneAt != null &&
      localDate(new Date(t.doneAt)) === today &&
      (view === 'myday' ? inMyDay(t, today) : !!t.due && t.due <= today),
  );
}

/**
 * Whether to celebrate: the same view went from some open tasks to none, and a task in it was
 * completed just now.
 */
export function shouldCelebrate(
  before: { view: string; open: number } | null,
  after: { view: string; open: number },
  doneToday: TaskEntity[],
  now: number,
): boolean {
  return (
    !!before &&
    before.view === after.view &&
    before.open > 0 &&
    after.open === 0 &&
    doneToday.some((t) => now - (t.doneAt ?? 0) < RECENT_MS)
  );
}
