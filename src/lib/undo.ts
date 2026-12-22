/**
 * The "Undo" message after completing or deleting something. One at a time: a new action
 * replaces the previous message (whose change then stays).
 */
import { useSyncExternalStore } from 'react';
import { store } from './store';
import { formatDue, localDate } from './dates';
import type { ListEntity, TaskEntity } from './types';
import { isNote } from './notes';
import { playSound } from './sounds';

export interface UndoMessage {
  id: number;
  text: string;
  undo: () => Promise<void>;
}

/** How long the message stays up. */
export const UNDO_MS = 7000;

let current: UndoMessage | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function showUndo(text: string, undo: () => Promise<void>) {
  clearTimeout(timer);
  current = { id: nextId++, text, undo };
  timer = setTimeout(dismissUndo, UNDO_MS);
  emit();
}

export function dismissUndo() {
  clearTimeout(timer);
  current = null;
  emit();
}

export async function undoLast() {
  const msg = current;
  if (!msg) return;
  dismissUndo();
  await msg.undo();
}

export function useUndo(): UndoMessage | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

const quoted = (title: string) => {
  const t = title.trim() || 'Untitled';
  return `"${t.length > 40 ? t.slice(0, 39) + '…' : t}"`;
};

// ---------- actions that can be undone ----------

const count = (n: number) => `${n} task${n === 1 ? '' : 's'}`;
const tasksOf = (ids: string[]) =>
  ids.map((id) => store.get(id) as TaskEntity | undefined).filter((t): t is TaskEntity => t?.type === 'task');

/** Complete one open task; returns how to put it back (null if it wasn't open). */
async function completeOne(taskId: string): Promise<{ undo: () => Promise<void>; movedTo: string | null } | null> {
  const before = store.get(taskId) as TaskEntity | undefined;
  if (before?.type !== 'task' || before.done) return null;
  if (isNote(before, store.get(before.listId) as ListEntity | undefined)) return null; // notes can't be completed
  const repeated = await store.setDone(before, true);
  return {
    movedTo: repeated?.due ?? null,
    undo: async () => {
      const latest = store.get(taskId) as TaskEntity | undefined;
      if (latest?.type !== 'task') return;
      // put back only what completing changed, keeping any edits made since
      const restored: TaskEntity = { ...latest, done: before.done, doneAt: before.doneAt, due: before.due };
      if (before.checklist) restored.checklist = before.checklist;
      else delete restored.checklist;
      if (before.myDay) restored.myDay = before.myDay;
      else delete restored.myDay;
      await store.save(restored);
      if (repeated) await store.purgeTask(repeated.copyId); // the completed copy
    },
  };
}

/** Complete or reopen a task (always the latest version). Completing offers Undo. */
export async function toggleDone(taskId: string) {
  const before = store.get(taskId) as TaskEntity | undefined;
  if (before?.type !== 'task') return;
  if (before.done) {
    playSound('uncheck');
    await store.setDone(before, false);
    return;
  }
  // before saving, so the sound lands with the tap; notes can't be completed, so stay quiet
  if (!isNote(before, store.get(before.listId) as ListEntity | undefined)) playSound('check');
  const done = await completeOne(taskId);
  if (!done) return;
  const text = done.movedTo
    ? `${quoted(before.title)} moved to ${formatDue({ due: done.movedTo, dueTime: before.dueTime })}`
    : `Completed ${quoted(before.title)}`;
  showUndo(text, done.undo);
}

/** Complete several tasks at once, with one Undo for all of them. */
export async function completeTasks(ids: string[]) {
  const open = tasksOf(ids).filter((t) => !t.done);
  if (open.length === 1) return toggleDone(open[0].id);
  if (open.some((t) => !isNote(t, store.get(t.listId) as ListEntity | undefined))) playSound('check');
  const undos = (await Promise.all(open.map((t) => completeOne(t.id)))).filter((u) => u !== null);
  if (undos.length) showUndo(`Completed ${count(undos.length)}`, async () => void (await Promise.all(undos.map((u) => u.undo()))));
}

/** Move several tasks to a list, with one Undo. */
export async function moveTasks(ids: string[], listId: string) {
  const list = store.get(listId) as ListEntity | undefined;
  const moving = tasksOf(ids).filter((t) => t.listId !== listId);
  if (list?.type !== 'list' || !moving.length) return;
  const before = moving.map((t) => ({ id: t.id, listId: t.listId, order: t.order }));
  await store.moveTasksToList(
    moving.map((t) => t.id),
    listId,
  );
  const what = moving.length === 1 ? quoted(moving[0].title) : count(moving.length);
  showUndo(`Moved ${what} to ${quoted(list.name)}`, async () => {
    await Promise.all(
      before.map(async (b) => {
        const latest = store.get(b.id) as TaskEntity | undefined;
        if (latest?.type !== 'task') return;
        const { order: _o, ...rest } = latest;
        await store.save<TaskEntity>(b.order === undefined ? { ...rest, listId: b.listId } : { ...rest, listId: b.listId, order: b.order });
      }),
    );
  });
}

/** Flag or unflag several tasks, with one Undo. */
export async function flagTasks(ids: string[], important: boolean) {
  const changing = tasksOf(ids).filter((t) => !!t.important !== important);
  if (!changing.length) return;
  await Promise.all(changing.map((t) => store.setImportant(t, important)));
  const what = changing.length === 1 ? quoted(changing[0].title) : count(changing.length);
  showUndo(`${important ? 'Flagged' : 'Unflagged'} ${what}`, async () => {
    await Promise.all(
      changing.map(async (t) => {
        const latest = store.get(t.id) as TaskEntity | undefined;
        if (latest?.type === 'task') await store.setImportant(latest, !important);
      }),
    );
  });
}

/** Add several tasks to My Day (or take them out), with one Undo. */
export async function setMyDayTasks(ids: string[], on: boolean) {
  const today = localDate();
  // notes stay out of My Day
  const changing = tasksOf(ids).filter((t) => (t.myDay === today) !== on && (!on || !isNote(t, store.get(t.listId) as ListEntity | undefined)));
  if (!changing.length) return;
  await Promise.all(changing.map((t) => store.setMyDay(t, on, today)));
  const what = changing.length === 1 ? quoted(changing[0].title) : count(changing.length);
  showUndo(on ? `Added ${what} to My Day` : `Removed ${what} from My Day`, async () => {
    await Promise.all(
      changing.map(async (t) => {
        const latest = store.get(t.id) as TaskEntity | undefined;
        if (latest?.type !== 'task') return;
        const { myDay: _m, ...rest } = latest;
        await store.save<TaskEntity>(t.myDay ? { ...rest, myDay: t.myDay } : rest);
      }),
    );
  });
}

/** Move several tasks to the Trash, with one Undo. */
export async function deleteTasks(ids: string[]) {
  const tasks = tasksOf(ids);
  if (tasks.length === 1) return deleteTask(tasks[0].id);
  if (!tasks.length) return;
  await Promise.all(tasks.map((t) => store.trashTask(t.id)));
  showUndo(`Moved ${count(tasks.length)} to Trash`, async () => void (await Promise.all(tasks.map((t) => store.restoreTask(t.id)))));
}

export async function deleteTask(taskId: string) {
  const task = store.get(taskId) as TaskEntity | undefined;
  if (task?.type !== 'task') return;
  await store.trashTask(taskId);
  showUndo(`Moved ${quoted(task.title)} to Trash`, () => store.restoreTask(taskId));
}

export async function deleteList(listId: string) {
  const list = store.get(listId) as ListEntity | undefined;
  if (list?.type !== 'list') return;
  await store.trashList(listId);
  showUndo(`Moved the list ${quoted(list.name)} to Trash`, () => store.restoreList(listId));
}

/** Move tasks to another day (null removes the date, and its time), with one Undo. */
export async function rescheduleTasks(ids: string[], due: string | null) {
  const changing = tasksOf(ids).filter((t) => t.due !== due);
  if (!changing.length) return;
  await Promise.all(changing.map((t) => store.save<TaskEntity>({ ...t, due, dueTime: due ? t.dueTime : null })));
  const one = changing.length === 1 ? changing[0] : null;
  const what = one ? quoted(one.title) : count(changing.length);
  const text = due ? `${what} moved to ${formatDue({ due, dueTime: one?.dueTime ?? null })}` : `Removed the date from ${what}`;
  showUndo(text, async () => {
    await Promise.all(
      changing.map(async (t) => {
        const latest = store.get(t.id) as TaskEntity | undefined;
        if (latest?.type === 'task') await store.save<TaskEntity>({ ...latest, due: t.due, dueTime: t.dueTime });
      }),
    );
  });
}

/** Snooze a task's reminder until `until`, with Undo. */
export async function snoozeTask(taskId: string, until: number) {
  const before = store.get(taskId) as TaskEntity | undefined;
  if (before?.type !== 'task' || before.done || !before.due || !before.dueTime) return;
  await store.snooze(before, until);
  const time = new Date(until).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  showUndo(`Snoozed ${quoted(before.title)} until ${time}`, async () => {
    const latest = store.get(taskId) as TaskEntity | undefined;
    if (latest?.type !== 'task') return;
    const { snoozed: _s, ...rest } = latest;
    await store.save<TaskEntity>(before.snoozed ? { ...rest, snoozed: before.snoozed } : rest);
  });
}
