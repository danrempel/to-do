/**
 * Subtasks: a checklist stored inside its task's (encrypted) record, so it syncs, backs up and
 * is deleted together with the task. Every change returns a new array; the task is then saved.
 */
import type { Subtask } from './types';

export const MAX_SUBTASK_LENGTH = 500;

/** Read a stored checklist defensively (it may come from another version or be malformed). */
export function readChecklist(raw: unknown): Subtask[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Subtask[] = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const { id, text, done } = x as Record<string, unknown>;
    if (typeof id !== 'string' || !id || seen.has(id) || typeof text !== 'string') continue;
    seen.add(id);
    out.push({ id, text: text.slice(0, MAX_SUBTASK_LENGTH), done: done === true });
  }
  return out;
}

export function progress(list: Subtask[]): { done: number; total: number } {
  return { done: list.filter((s) => s.done).length, total: list.length };
}

export function addSubtask(list: Subtask[], id: string, text: string): Subtask[] {
  const t = text.trim().slice(0, MAX_SUBTASK_LENGTH);
  return t ? [...list, { id, text: t, done: false }] : list;
}

export function updateSubtask(list: Subtask[], id: string, patch: Partial<Omit<Subtask, 'id'>>): Subtask[] {
  return list.map((s) => (s.id === id ? { ...s, ...patch, text: (patch.text ?? s.text).slice(0, MAX_SUBTASK_LENGTH) } : s));
}

export function removeSubtask(list: Subtask[], id: string): Subtask[] {
  return list.filter((s) => s.id !== id);
}

/** Move a subtask to where another one is (drag and drop). */
export function moveSubtask(list: Subtask[], fromId: string, toId: string): Subtask[] {
  const from = list.findIndex((s) => s.id === fromId);
  const to = list.findIndex((s) => s.id === toId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** For a repeating task's next occurrence: same subtasks, all unchecked. */
export function resetChecklist(list: Subtask[]): Subtask[] {
  return list.map((s) => ({ ...s, done: false }));
}
