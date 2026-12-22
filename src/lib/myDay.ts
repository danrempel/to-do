/**
 * My Day: tasks picked for today, without changing their due dates (pure, tested). A task is in
 * My Day while its `myDay` is today's date, so the list empties itself overnight with no writes.
 */
import { addDays, byDue } from './dates';
import type { TaskEntity } from './types';

export const inMyDay = (t: Pick<TaskEntity, 'myDay'>, today: string) => t.myDay === today;

export interface SuggestionGroup {
  title: string;
  tasks: TaskEntity[];
}

/**
 * Open tasks worth adding to My Day, in groups: left over from an earlier My Day, overdue, due
 * today, flagged, and due in the next three days. Each task appears once, in its first group.
 */
export function myDaySuggestions(tasks: TaskEntity[], today: string): SuggestionGroup[] {
  const open = tasks.filter((t) => !t.done && !inMyDay(t, today));
  const seen = new Set<string>();
  const group = (title: string, picked: TaskEntity[]): SuggestionGroup => {
    const fresh = picked.filter((t) => !seen.has(t.id));
    for (const t of fresh) seen.add(t.id);
    return { title, tasks: fresh };
  };
  const soon = addDays(today, 3);
  return [
    group(
      'From an earlier My Day',
      open.filter((t) => t.myDay && t.myDay < today).sort((a, b) => (b.myDay! > a.myDay! ? 1 : b.myDay! < a.myDay! ? -1 : byDue(a, b))),
    ),
    group('Overdue', open.filter((t) => t.due && t.due < today).sort(byDue)),
    group('Due today', open.filter((t) => t.due === today).sort(byDue)),
    group('Flagged', open.filter((t) => t.important).sort(byDue)),
    group('Coming up', open.filter((t) => t.due && t.due > today && t.due <= soon).sort(byDue)),
  ].filter((g) => g.tasks.length);
}
