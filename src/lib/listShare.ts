/**
 * Keeps shared lists' copies on the reminder server up to date (the format is in sharedList.ts).
 *
 * Any device with the server key (Settings → Notifications) sends a list's copy again when the
 * list or its open tasks change, and turns links off for lists that were deleted or stopped
 * sharing. Which copies this device last sent is kept in localStorage as share ids and record
 * times only, never content.
 */
import { store } from './store';
import { pushServerKey } from './push';
import { encryptSharedList, newListShare, readListShare, shareFingerprint, snapshotList, type ListShare } from './sharedList';
import type { ListEntity } from './types';

const KNOWN_KEY = 'todo-list-shares';

export const NEEDS_SERVER =
  'Sharing keeps the encrypted copy on your reminder server. Turn on reminders while the app is closed in Settings → Notifications first.';

function readKnown(): Record<string, string> {
  try {
    const k = JSON.parse(localStorage.getItem(KNOWN_KEY) ?? '{}');
    return k && typeof k === 'object' ? k : {};
  } catch {
    return {};
  }
}
function setKnown(id: string, fingerprint: string | null) {
  const k = readKnown();
  if (fingerprint === null) delete k[id];
  else k[id] = fingerprint;
  localStorage.setItem(KNOWN_KEY, JSON.stringify(k));
}

class ShareError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call(secret: string, id: string, method: 'PUT' | 'DELETE', body?: unknown): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api/share/${id}`, {
      method,
      headers: { Authorization: `Bearer ${secret}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ShareError(0, "Couldn't reach the server. Check your connection and try again.");
  }
  if (res.ok) return;
  if (res.status === 401) throw new ShareError(401, "This device's server key doesn't match the one set in Cloudflare.");
  if (res.status === 409) throw new ShareError(409, 'This link has been turned off.');
  if (res.status === 413) throw new ShareError(413, 'This list is too big to share.');
  if (res.status === 404 || res.status === 405) throw new ShareError(res.status, "The server doesn't offer sharing yet. Deploy the latest version first.");
  throw new ShareError(res.status, `The server answered ${res.status}.`);
}

/** Send a list's copy, encrypted with its share's own key. */
async function upload(secret: string, list: ListEntity, share: ListShare) {
  const tasks = store.tasks();
  const data = await encryptSharedList(share, snapshotList(list, tasks));
  await call(secret, share.id, 'PUT', { ver: Date.now(), data });
  setKnown(share.id, shareFingerprint(list, tasks));
}

const latestList = (id: string) => {
  const l = store.get(id);
  if (l?.type !== 'list') throw new Error('That list no longer exists.');
  return l;
};

/** Make a link for a list: a new id and key, its copy sent, then the share saved on the list. */
export async function startSharing(listId: string): Promise<ListShare> {
  const secret = pushServerKey();
  if (!secret) throw new Error(NEEDS_SERVER);
  const share = newListShare();
  await upload(secret, latestList(listId), share);
  const saved = await store.save<ListEntity>({ ...latestList(listId), share });
  setKnown(share.id, shareFingerprint(saved, store.tasks())); // saving changed the list's time, not its copy
  return share;
}

/** Turn a list's link off for good. A new link can be made later; this one never works again. */
export async function stopSharing(listId: string): Promise<void> {
  const share = readListShare(latestList(listId).share);
  if (!share) return;
  const secret = pushServerKey();
  if (!secret) throw new Error(NEEDS_SERVER);
  await call(secret, share.id, 'DELETE');
  setKnown(share.id, null);
  const { share: _gone, ...rest } = latestList(listId);
  await store.save<ListEntity>(rest);
}

let running: Promise<void> | null = null;
let again = false;

/** Bring the server's copies in line with the lists on this device. */
export function syncShares(): Promise<void> {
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
    } catch (e) {
      console.warn('Updating shared lists failed', e);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function syncOnce() {
  const secret = pushServerKey();
  if (!secret || !store.unlocked || !navigator.onLine) return;
  const known = readKnown();
  const active = new Set<string>();
  // all lists, including those in the Trash: deleting a list turns its link off
  for (const e of store.all()) {
    if (e.type !== 'list') continue;
    const share = readListShare(e.share);
    if (!share) continue;
    if (e.trashedAt) {
      await call(secret, share.id, 'DELETE');
      setKnown(share.id, null);
      const { share: _gone, ...rest } = e;
      await store.save<ListEntity>(rest); // so restoring the list doesn't show a dead link
      continue;
    }
    active.add(share.id);
    if (known[share.id] === shareFingerprint(e, store.tasks()) || known[share.id] === 'off') continue;
    try {
      await upload(secret, e, share);
    } catch (err) {
      // turned off on another device, whose change to the list hasn't arrived here yet
      if (err instanceof ShareError && err.status === 409) setKnown(share.id, 'off');
      else throw err;
    }
  }
  // links this device sent whose list is gone for good, or stopped sharing on another device
  for (const id of Object.keys(known)) {
    if (active.has(id)) continue;
    await call(secret, id, 'DELETE');
    setKnown(id, null);
  }
}

let started = false;
/** Keep shared copies up to date: shortly after changes, on start and when back online. */
export function startListShares() {
  if (started) return;
  started = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = (ms = 3000) => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncShares(), ms);
  };
  soon(1500);
  store.subscribe(() => soon());
  window.addEventListener('online', () => soon(1000));
}
