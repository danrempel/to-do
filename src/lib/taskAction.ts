/**
 * The Done and Snooze buttons on reminder notifications (pure, tested). The service worker can't
 * decrypt tasks, so it hands the button press to the app: as a message to an open window, or as
 * ?act=<action>&task=<id> when it has to open one. src/lib/notifyActions.ts carries it out.
 */
export type TaskActionKind = 'done' | 'snooze';
export interface TaskAction {
  action: TaskActionKind;
  task: string;
}

export const SNOOZE_MS = 3_600_000;

const isKind = (a: unknown): a is TaskActionKind => a === 'done' || a === 'snooze';
const isId = (t: unknown): t is string => typeof t === 'string' && t.length > 0 && t.length <= 100;

/** A message from the service worker, or null when it isn't a valid task action. */
export function actionFromMessage(data: unknown): TaskAction | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  return d.type === 'task-action' && isKind(d.action) && isId(d.task) ? { action: d.action, task: d.task } : null;
}

/** The page's query string, or null when it doesn't carry a task action. */
export function actionFromSearch(search: string): TaskAction | null {
  const p = new URLSearchParams(search);
  const action = p.get('act');
  const task = p.get('task');
  return isKind(action) && isId(task) ? { action, task } : null;
}
