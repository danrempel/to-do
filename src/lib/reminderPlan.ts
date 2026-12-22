/**
 * Keeping the reminder server's list in step with the tasks (pure, tested).
 *
 * The server holds one row per task and device: when to deliver it, the version of the task it
 * was made from (the task's updatedAt), and the encrypted message. Each device compares what
 * its tasks want with what the server has and sends only the differences.
 *
 * Devices can be out of date with each other (sync hasn't run yet), so a row is never replaced
 * or removed by a device holding an older version of its task than the one the row came from.
 * The server enforces the same rule, so two devices can't undo each other's newer changes.
 */
import type { TaskEntity } from './types';
import { dueTimestamp } from './dates';

export interface ServerReminder {
  /** Reminder id: a hash of the task id, so the server can't match it to synced records. */
  rid: string;
  /** Which device (push subscription) it goes to. */
  sub: string;
  at: number;
  ver: number;
}

/** What one task wants: a reminder at `at`, or none (null). */
export interface Wanted {
  rid: string;
  task: TaskEntity;
  at: number | null;
}

export interface Plan {
  put: { rid: string; sub: string; at: number; ver: number; task: TaskEntity }[];
  del: { rid: string; sub: string; ver: number }[];
}

/** Reminders are scheduled up to a year ahead; later ones are added as the date gets closer. */
export const HORIZON_MS = 365 * 86_400_000;

/**
 * When an open task (not in the Trash) with a due date and time alerts: its due time, or the time
 * it was snoozed until while that snooze still belongs to the current due date and time.
 */
export function alertAt(task: TaskEntity): number | null {
  if (task.done || task.trashedAt) return null;
  const due = dueTimestamp(task);
  if (due === null) return null;
  const s = task.snoozed;
  return s && typeof s.until === 'number' && s.due === `${task.due} ${task.dueTime}` ? s.until : due;
}

/** When a task should remind, or null: its alert time, if that is in the future (within the horizon). */
export function reminderAt(task: TaskEntity, now: number): number | null {
  const at = alertAt(task);
  return at !== null && at > now && at <= now + HORIZON_MS ? at : null;
}

export function planReminders(wanted: Wanted[], subs: string[], rows: ServerReminder[], now: number): Plan {
  const plan: Plan = { put: [], del: [] };
  const byKey = new Map(rows.map((r) => [`${r.rid} ${r.sub}`, r]));
  for (const { rid, task, at } of wanted) {
    const ver = task.updatedAt;
    for (const sub of subs) {
      const row = byKey.get(`${rid} ${sub}`);
      if (row && row.ver > ver) continue; // the server has a newer version than this device
      if (at !== null) {
        if (!row || row.ver < ver || row.at !== at) plan.put.push({ rid, sub, at, ver, task });
      } else if (row && row.at > now) {
        // no longer wanted (done, time removed or moved into the past); past rows are already being sent
        plan.del.push({ rid, sub, ver });
      }
    }
  }
  // rows for tasks this device doesn't know (made elsewhere and not synced yet, or deleted) are left alone
  return plan;
}
