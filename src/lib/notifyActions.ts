/**
 * Carries out the Done and Snooze buttons of reminder notifications (see taskAction.ts). Started
 * before the app renders, so a press that opened the app isn't lost; presses wait for unlock.
 */
import { store } from './store';
import { actionFromMessage, actionFromSearch, SNOOZE_MS, type TaskAction } from './taskAction';
import { snoozeTask, toggleDone } from './undo';
import type { TaskEntity } from './types';

const waiting: TaskAction[] = [];

async function run({ action, task }: TaskAction) {
  const t = store.live(task) as TaskEntity | undefined;
  if (t?.type !== 'task' || t.done) return;
  if (action === 'done') await toggleDone(task);
  else await snoozeTask(task, Date.now() + SNOOZE_MS);
}

function flush() {
  if (!store.unlocked) return;
  // after the app's first render, so the Undo message has somewhere to show
  for (const a of waiting.splice(0)) setTimeout(() => void run(a));
}

export function startNotificationActions() {
  const linked = actionFromSearch(location.search);
  if (linked) {
    waiting.push(linked);
    history.replaceState(history.state, '', location.pathname);
  }
  navigator.serviceWorker?.addEventListener('message', (e: MessageEvent) => {
    const a = actionFromMessage(e.data);
    if (!a) return;
    waiting.push(a);
    flush();
  });
  store.subscribe(flush);
  flush();
}
