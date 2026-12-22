/**
 * Notes lists (pure, tested): lists of things to refer back to rather than do. Their open items
 * can't be completed, have no checkbox and stay out of the to-do views (My Day, Today, Upcoming,
 * Important, All tasks) and the app badge. They can still have a date and time, for a reminder.
 * A task moved to an ordinary list is a task again; completed tasks in a notes list (done before
 * it became one) behave as before, so they can be reopened.
 */
import type { ListEntity, TaskEntity } from './types';

export function isNotesList(list: Pick<ListEntity, 'notes' | 'isInbox'> | null | undefined): boolean {
  return !!list?.notes && !list.isInbox;
}

/** An open item in a notes list. */
export function isNote(task: Pick<TaskEntity, 'done'>, list: Pick<ListEntity, 'notes' | 'isInbox'> | null | undefined): boolean {
  return !task.done && isNotesList(list);
}

/** The tasks that aren't in a notes list: what the to-do views and counts show. */
export function withoutNotes<T extends Pick<TaskEntity, 'listId'>>(tasks: T[], lists: Pick<ListEntity, 'id' | 'notes' | 'isInbox'>[]): T[] {
  const notes = new Set(lists.filter(isNotesList).map((l) => l.id));
  return notes.size ? tasks.filter((t) => !notes.has(t.listId)) : tasks;
}
