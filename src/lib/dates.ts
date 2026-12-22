import type { ListEntity, TaskEntity } from './types';
import { compareText } from './text';

const pad = (n: number) => String(n).padStart(2, '0');

export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days));
}

/** When a task with a due date and time comes due (local time), as a timestamp; null without a time. */
export function dueTimestamp(t: Pick<TaskEntity, 'due' | 'dueTime'>): number | null {
  if (!t.due || !t.dueTime) return null;
  const [y, m, d] = t.due.split('-').map(Number);
  const [hh, mm] = t.dueTime.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}

export type DueState = 'overdue' | 'today' | 'soon' | 'later' | null;

export function dueState(t: Pick<TaskEntity, 'due' | 'dueTime' | 'done'>, now = new Date()): DueState {
  if (!t.due || t.done) return null;
  const today = localDate(now);
  if (t.due < today) return 'overdue';
  if (t.due === today) {
    if (t.dueTime && t.dueTime < `${pad(now.getHours())}:${pad(now.getMinutes())}`) return 'overdue';
    return 'today';
  }
  if (t.due <= addDays(today, 7)) return 'soon';
  return 'later';
}

export function formatDue(t: Pick<TaskEntity, 'due' | 'dueTime'>, now = new Date()): string {
  if (!t.due) return '';
  const today = localDate(now);
  let label: string;
  if (t.due === today) label = 'Today';
  else if (t.due === addDays(today, 1)) label = 'Tomorrow';
  else if (t.due === addDays(today, -1)) label = 'Yesterday';
  else {
    const [y, m, d] = t.due.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const sameYear = y === now.getFullYear();
    const withinWeek = t.due > today && t.due <= addDays(today, 6);
    label = withinWeek
      ? date.toLocaleDateString(undefined, { weekday: 'long' })
      : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' });
  }
  if (t.dueTime) label += ' ' + formatTime(t.dueTime);
  return label;
}

/** "5:00 PM" (or "17:00", as the device's locale prefers) for an HH:MM time. */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/**
 * Manual sort: by the dragged order. Tasks with no order yet (for example, added on a device
 * running an older version) come first, newest first.
 */
export function byManual(a: TaskEntity, b: TaskEntity): number {
  const ao = a.order ?? -Infinity;
  const bo = b.order ?? -Infinity;
  if (ao !== bo) return ao < bo ? -1 : 1;
  return b.createdAt - a.createdAt;
}

/** Sort by title, A–Z (dir 1) or Z–A (dir -1); equal titles keep the newest first. */
export function byTitle(dir: 1 | -1) {
  return (a: TaskEntity, b: TaskEntity) => dir * compareText(a.title, b.title) || b.createdAt - a.createdAt;
}

export type ListSort = NonNullable<ListEntity['sort']>;

/** A list's sort, read defensively (missing or unknown means by due date). */
export function listSort(list: Pick<ListEntity, 'sort'> | undefined): ListSort {
  const s = list?.sort;
  return s === 'manual' || s === 'az' || s === 'za' ? s : 'due';
}

/** How a list orders its open tasks (before flagged ones are lifted to the top). */
export function listOrder(list: Pick<ListEntity, 'sort'> | undefined): (a: TaskEntity, b: TaskEntity) => number {
  const s = listSort(list);
  return s === 'manual' ? byManual : s === 'az' ? byTitle(1) : s === 'za' ? byTitle(-1) : byDue;
}

/** Sort: tasks flagged important first, keeping their order otherwise (Array.sort is stable). */
export function byImportance(a: TaskEntity, b: TaskEntity): number {
  return Number(!!b.important) - Number(!!a.important);
}

/** A list's sort with its flagged tasks on top; each group keeps the list's own order. */
export function importantFirst(sort: (a: TaskEntity, b: TaskEntity) => number) {
  return (a: TaskEntity, b: TaskEntity) => byImportance(a, b) || sort(a, b);
}

/**
 * Where a dragged task lands in a list shown flagged-first. It stays in its own group, so a
 * drop on the other group lands at the near end of its own (the bottom of the flagged tasks,
 * or the top of the rest). Returns the id of the task to drop it next to.
 */
export function dropTarget(shown: TaskEntity[], activeId: string, overId: string): string {
  const active = shown.find((t) => t.id === activeId);
  const over = shown.find((t) => t.id === overId);
  if (!active || !over || !!active.important === !!over.important) return overId;
  const group = shown.filter((t) => !!t.important === !!active.important);
  return (active.important ? group[group.length - 1] : group[0]).id;
}

/**
 * Sort: tasks with a due date first (earliest first, ties oldest first), then the undated ones
 * newest first, so a task just added without a date shows near the top rather than at the bottom.
 */
export function byDue(a: TaskEntity, b: TaskEntity): number {
  const ad = a.due ? `${a.due} ${a.dueTime ?? '99:99'}` : '9999';
  const bd = b.due ? `${b.due} ${b.dueTime ?? '99:99'}` : '9999';
  if (ad !== bd) return ad < bd ? -1 : 1;
  return a.due ? a.createdAt - b.createdAt : b.createdAt - a.createdAt;
}
