/**
 * Version 1 reminders, all done on the device (the server cannot read due dates):
 * - app icon badge with the number of overdue + due-today tasks
 * - a notification when a task with a due time comes due while the app is open or in the background
 */
import { dueState } from './dates';
import { alertAt } from './reminderPlan';
import { isNote, withoutNotes } from './notes';
import type { ListEntity } from './types';
import { store } from './store';

const NOTIFIED_KEY = 'todo-notified';
/** Must match the buttons in public/push-sw.js. Notes can't be completed, so they only snooze. */
const NOTIFICATION_ACTIONS = [
  { action: 'done', title: 'Done' },
  { action: 'snooze', title: 'Snooze 1 hour' },
];
const NOTE_ACTIONS = NOTIFICATION_ACTIONS.slice(1);

export function notificationsSupported(): boolean {
  return 'Notification' in window;
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

export async function enableNotifications(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.requestPermission();
}

async function show(title: string, body: string, tag: string, note = false) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    // data.task: tapping it opens the task (public/push-sw.js)
    // the Done and Snooze buttons are handled in the service worker and src/lib/notifyActions.ts
    if (reg) await reg.showNotification(title, { body, tag, icon: '/pwa-192x192.png', badge: '/badge-96.png', data: { task: tag }, actions: note ? NOTE_ACTIONS : NOTIFICATION_ACTIONS } as NotificationOptions);
    else new Notification(title, { body, tag });
  } catch (e) {
    console.warn('Notification failed', e);
  }
}

function readNotified(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function check() {
  if (!store.unlocked) return;
  const tasks = store.tasks();
  const todo = withoutNotes(tasks, store.lists()); // notes still remind, but don't count as due

  const count = todo.filter((t) => {
    const s = dueState(t);
    return s === 'overdue' || s === 'today';
  }).length;
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  if (count) nav.setAppBadge?.(count).catch(() => {});
  else nav.clearAppBadge?.().catch(() => {});

  if (notificationPermission() !== 'granted') return;
  const now = Date.now();
  const notified = readNotified();
  let dirty = false;
  for (const t of tasks) {
    const at = alertAt(t);
    if (at === null) continue;
    // fire once, if it came due in the last hour
    if (at <= now && now - at < 3_600_000 && notified[t.id] !== at) {
      notified[t.id] = at;
      dirty = true;
      const note = isNote(t, store.get(t.listId) as ListEntity | undefined);
      void show(t.title, t.snoozed && at === t.snoozed.until ? 'Snoozed reminder' : note ? 'Reminder' : 'Due now', t.id, note);
    }
  }
  if (dirty) {
    for (const [id, at] of Object.entries(notified)) if (now - at > 7 * 86_400_000) delete notified[id];
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(notified));
  }
}

export function startReminders() {
  check();
  store.subscribe(check);
  setInterval(check, 30_000);
}
