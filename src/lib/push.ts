/**
 * Notifications while the app is closed, through the reminder server (worker/index.ts).
 *
 * Each device subscribes to push messages and keeps the server's list of reminders in step with
 * the tasks: what's due, for which device, and an encrypted message (see webpush.ts) that only
 * that device can read. At the time, the server forwards the message and the service worker
 * (public/push-sw.js) shows it.
 *
 * The server key (PUSH_SECRET) is kept in localStorage on each device. It isn't task content:
 * it lets someone schedule notifications to your devices and see when reminders are due.
 */
import { useSyncExternalStore } from 'react';
import { store } from './store';
import { encryptPush, MAX_PUSH_PLAINTEXT } from './webpush';
import { b64uDecode, b64uEncode } from './base64url';
import { planReminders, reminderAt, type ServerReminder, type Wanted } from './reminderPlan';
import type { ListEntity, TaskEntity } from './types';
import { isNote } from './notes';
import { dueTimestamp } from './dates';

const CONFIG_KEY = 'todo-push';

interface PushConfig {
  /** The server key, as set in Cloudflare (PUSH_SECRET). */
  secret: string;
  /** This device's subscription id on the server. */
  device: string;
}

interface ServerState {
  publicKey: string;
  subscriptions: { id: string; p256dh: string; auth: string }[];
  reminders: ServerReminder[];
}

export interface PushStatus {
  on: boolean;
  /** Reminders the server holds for this device. */
  scheduled: number | null;
  lastSync: number | null;
  error: string | null;
}

// ---------- status, for the Settings screen ----------

let status: PushStatus = { on: !!readConfig(), scheduled: null, lastSync: null, error: null };
const listeners = new Set<() => void>();
function setStatus(next: Partial<PushStatus>) {
  status = { ...status, ...next };
  listeners.forEach((l) => l());
}
export function usePushStatus(): PushStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

function readConfig(): PushConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null');
    return c && typeof c.secret === 'string' && typeof c.device === 'string' ? c : null;
  } catch {
    return null;
  }
}

/** The server key this device uses, to enter on another device. */
export function pushServerKey(): string | null {
  return readConfig()?.secret ?? null;
}

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** A new random server key, to set as PUSH_SECRET in Cloudflare. */
export function newServerKey(): string {
  return b64uEncode(crypto.getRandomValues(new Uint8Array(24)));
}

// ---------- talking to the server ----------

async function api<T>(secret: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/push/${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${secret}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new Error("Couldn't reach the reminder server. Check your connection.");
  }
  if (res.status === 503) throw new Error("The reminder server isn't set up yet: PUSH_SECRET is missing in Cloudflare (or the latest deploy hasn't finished).");
  if (res.status === 401) throw new Error("That key doesn't match the PUSH_SECRET set in Cloudflare.");
  if (res.status === 404 && path === 'state') throw new Error('This version of the app has no reminder server. Deploy the latest version first.');
  if (!res.ok) throw new Error(`The reminder server answered ${res.status}.`);
  return res.json() as Promise<T>;
}

async function serviceWorker(): Promise<ServiceWorkerRegistration> {
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((r) => setTimeout(() => r(null), 10_000)),
  ]);
  if (!reg) throw new Error("The app's service worker isn't running. Reload the app and try again.");
  return reg;
}

/** Subscribe this browser (again if needed) and register it with the server. Returns its id. */
async function register(secret: string, publicKey: string): Promise<string> {
  const reg = await serviceWorker();
  let sub = await reg.pushManager.getSubscription();
  const key = sub?.options.applicationServerKey;
  if (sub && (!key || b64uEncode(new Uint8Array(key)) !== publicKey)) {
    await sub.unsubscribe(); // made for a different server key
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uDecode(publicKey) });
  const { endpoint, keys } = sub.toJSON();
  const { id } = await api<{ id: string }>(secret, 'subscriptions', { method: 'POST', body: { endpoint, ...keys } });
  return id;
}

export async function turnOnPush(secret: string): Promise<void> {
  secret = secret.trim();
  if (secret.length < 16) throw new Error('Enter the server key (at least 16 characters).');
  const state = await api<ServerState>(secret, 'state'); // checks the key before asking for permission
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error("Notifications are blocked for this app. Allow them in the browser's site settings, then try again.");
  }
  const device = await register(secret, state.publicKey);
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ secret, device } satisfies PushConfig));
  setStatus({ on: true, error: null });
  await syncReminders();
}

export async function turnOffPush(): Promise<void> {
  const config = readConfig();
  localStorage.removeItem(CONFIG_KEY);
  setStatus({ on: false, scheduled: null, lastSync: null, error: null });
  try {
    if (config) await api(config.secret, `subscriptions/${config.device}`, { method: 'DELETE' });
  } finally {
    const reg = await navigator.serviceWorker?.getRegistration();
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
  }
}

/** Send this device a notification in a few seconds, through the server. */
export async function sendTestPush(delaySeconds: number): Promise<void> {
  const config = readConfig();
  if (!config) throw new Error('Turn on notifications first.');
  const state = await api<ServerState>(config.secret, 'state');
  const me = state.subscriptions.find((s) => s.id === config.device);
  if (!me) throw new Error('This device is no longer registered. Turn notifications off and on again.');
  const message = { title: 'Test reminder', body: 'Reminders reach this device while the app is closed.', tag: 'test' };
  const body = await encryptPush(new TextEncoder().encode(JSON.stringify(message)), me.p256dh, me.auth);
  await api(config.secret, 'reminders', {
    method: 'POST',
    body: { put: [{ rid: `test-${b64uEncode(crypto.getRandomValues(new Uint8Array(6)))}`, sub: me.id, at: Date.now() + delaySeconds * 1000, ver: 0, body: b64uEncode(body) }] },
  });
}

// ---------- keeping the server in step ----------

const ridCache = new Map<string, string>();
/** The server's id for a task's reminders: a hash, so it can't be matched to the synced records. */
async function reminderId(taskId: string): Promise<string> {
  let rid = ridCache.get(taskId);
  if (!rid) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`todo-reminder:${taskId}`));
    rid = b64uEncode(new Uint8Array(digest)).slice(0, 22);
    ridCache.set(taskId, rid);
  }
  return rid;
}

function messageFor(task: TaskEntity, at: number): Uint8Array {
  // the due time, also when snoozed past it
  const time = new Date(dueTimestamp(task) ?? at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const note = isNote(task, store.get(task.listId) as ListEntity | undefined);
  // a note's reminder offers no Done button (public/push-sw.js)
  const message = { title: task.title || 'Untitled task', body: note ? `Reminder, ${time}` : `Due at ${time}`, task: task.id, ...(note ? { note: true } : {}) };
  let bytes = new TextEncoder().encode(JSON.stringify(message));
  if (bytes.length > MAX_PUSH_PLAINTEXT) {
    message.title = message.title.slice(0, 500) + '…';
    bytes = new TextEncoder().encode(JSON.stringify(message));
  }
  return bytes;
}

let running: Promise<void> | null = null;
let again = false;

/** Bring the server's reminders in line with the tasks on this device. */
export function syncReminders(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function syncOnce() {
  const config = readConfig();
  if (!config || !store.unlocked) return;
  try {
    let state = await api<ServerState>(config.secret, 'state');
    if (!state.subscriptions.some((s) => s.id === config.device) || !(await subscribedHere())) {
      // the server dropped this device (its subscription expired) or the browser renewed it
      if (Notification.permission !== 'granted') throw new Error('Notifications are blocked for this app. Allow them, then turn this on again.');
      const device = await register(config.secret, state.publicKey);
      if (device !== config.device) {
        localStorage.setItem(CONFIG_KEY, JSON.stringify({ ...config, device }));
        await api(config.secret, `subscriptions/${config.device}`, { method: 'DELETE' }).catch(() => {});
      }
      state = await api<ServerState>(config.secret, 'state');
    }

    const now = Date.now();
    const wanted: Wanted[] = await Promise.all(
      // including tasks in the Trash, so their reminders are removed
      store.allTasks().map(async (task) => ({ rid: await reminderId(task.id), task, at: reminderAt(task, now) })),
    );
    const plan = planReminders(wanted, state.subscriptions.map((s) => s.id), state.reminders, now);

    const keys = new Map(state.subscriptions.map((s) => [s.id, s]));
    const put = await Promise.all(
      plan.put.map(async (p) => {
        const sub = keys.get(p.sub)!;
        const body = await encryptPush(messageFor(p.task, p.at), sub.p256dh, sub.auth);
        return { rid: p.rid, sub: p.sub, at: p.at, ver: p.ver, body: b64uEncode(body) };
      }),
    );
    for (let i = 0; i < Math.max(put.length, plan.del.length); i += 500) {
      await api(config.secret, 'reminders', { method: 'POST', body: { put: put.slice(i, i + 500), del: plan.del.slice(i, i + 500) } });
    }

    const device = readConfig()?.device;
    const mine = state.reminders.filter((r) => r.sub === device && r.at > now && !plan.del.some((d) => d.rid === r.rid && d.sub === r.sub));
    const added = put.filter((p) => p.sub === device && !mine.some((r) => r.rid === p.rid)).length;
    setStatus({ on: true, scheduled: mine.length + added, lastSync: Date.now(), error: null });
  } catch (e) {
    setStatus({ error: e instanceof Error ? e.message : String(e) });
  }
}

/** Whether this browser still has a push subscription (it can be dropped, e.g. when site data is cleared). */
async function subscribedHere(): Promise<boolean> {
  const reg = await navigator.serviceWorker?.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}

let started = false;
/** Keep reminders in step: after changes (shortly, so typing doesn't send each letter), on start and every 30 minutes. */
export function startPush() {
  if (started || !pushSupported()) return;
  started = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = (ms = 3000) => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncReminders(), ms);
  };
  soon(1000);
  store.subscribe(() => soon());
  window.addEventListener('online', () => soon(1000));
  setInterval(() => soon(0), 30 * 60_000);
}
