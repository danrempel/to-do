/**
 * Optional sync through Supabase. The server only ever sees:
 *   - record ids, timestamps, deleted flags and ciphertext (table `records`)
 *   - encrypted image bytes (storage bucket `attachments`)
 *   - the vault, i.e. the data key wrapped by your passphrase / recovery key (table `vaults`)
 * The app works fully without it; nothing here runs until a Supabase project is configured.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { db, delMeta, getMeta, setMeta } from './db';
import { store } from './store';
import { getLocalVault, saveLocalVault } from './vault';
import type { Vault } from './crypto';

export interface SyncConfig {
  url: string;
  anonKey: string;
}

export type SyncState = 'off' | 'signed-out' | 'idle' | 'syncing' | 'offline' | 'error' | 'vault-mismatch';

export interface SyncStatus {
  state: SyncState;
  email?: string;
  lastSync?: number;
  error?: string;
}

const BUCKET = 'attachments';
const PAGE = 500;

let client: SupabaseClient | null = null;
let status: SyncStatus = { state: 'off' };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
let again = false;

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
}

export function getSyncStatus(): SyncStatus {
  return status;
}

export function subscribeSync(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export async function getSyncConfig(): Promise<SyncConfig | null> {
  const saved = await getMeta<SyncConfig>('syncConfig');
  if (saved) return saved;
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  return url && anonKey ? { url, anonKey } : null;
}

export function normalizeSyncConfig(cfg: SyncConfig): SyncConfig {
  return { url: cfg.url.trim().replace(/\/+$/, ''), anonKey: cfg.anonKey.trim() };
}

/** Same Supabase project and key, ignoring stray spaces and a trailing slash. */
export function sameSyncConfig(a: SyncConfig | null, b: SyncConfig | null): boolean {
  if (!a || !b) return !a && !b;
  const x = normalizeSyncConfig(a);
  const y = normalizeSyncConfig(b);
  return x.url === y.url && x.anonKey === y.anonKey;
}

export type SaveConfigResult = 'unchanged' | 'saved' | 'saved-signed-out' | 'cleared';

/**
 * Save the Supabase project details. Saving the same details again changes nothing, so you
 * stay signed in. Changing them signs you out, because a session belongs to one project.
 */
export async function saveSyncConfig(cfg: SyncConfig | null): Promise<SaveConfigResult> {
  const current = await getSyncConfig();
  if (sameSyncConfig(cfg, current) && (client || !cfg)) return 'unchanged';
  const wasSignedIn = client ? !!(await client.auth.getSession()).data.session : false;
  if (client) await client.auth.signOut().catch(() => {});
  client = null;
  await delMeta('lastPull');
  if (cfg) await setMeta('syncConfig', normalizeSyncConfig(cfg));
  else await delMeta('syncConfig');
  await initSync();
  if (!cfg) return 'cleared';
  return wasSignedIn ? 'saved-signed-out' : 'saved';
}

/** Save the details if they differ from what's stored, so Sign in uses what's in the form. */
export async function applySyncConfigIfChanged(cfg: SyncConfig): Promise<void> {
  if (!sameSyncConfig(cfg, await getSyncConfig()) || !client) await saveSyncConfig(cfg);
}

export async function initSync() {
  const cfg = await getSyncConfig();
  if (!cfg) {
    client = null;
    setStatus({ state: 'off', email: undefined, error: undefined });
    return;
  }
  client = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'todo-auth' },
  });
  const { data } = await client.auth.getSession();
  setStatus({
    state: data.session ? 'idle' : 'signed-out',
    email: data.session?.user.email,
    error: undefined,
  });
  client.auth.onAuthStateChange((_event, session) => {
    if (!session) setStatus({ state: client ? 'signed-out' : 'off', email: undefined });
    else if (status.state === 'signed-out') setStatus({ state: 'idle', email: session.user.email });
  });
}

function requireClient(): SupabaseClient {
  if (!client) throw new Error('Sync is not set up yet. Add your Supabase details first.');
  return client;
}

async function userId(): Promise<string | null> {
  const { data } = await requireClient().auth.getSession();
  return data.session?.user.id ?? null;
}

// ---------- account ----------

export async function signUp(email: string, password: string): Promise<'signed-in' | 'confirm-email'> {
  const { data, error } = await requireClient().auth.signUp({ email, password });
  if (error) throw error;
  if (!data.session) return 'confirm-email';
  setStatus({ state: 'idle', email: data.session.user.email });
  return 'signed-in';
}

export async function signIn(email: string, password: string) {
  const { data, error } = await requireClient().auth.signInWithPassword({ email, password });
  if (error) throw error;
  setStatus({ state: 'idle', email: data.user.email, error: undefined });
}

export async function signOut() {
  await requireClient().auth.signOut();
  await delMeta('lastPull');
  setStatus({ state: 'signed-out', email: undefined });
}

// ---------- vault ----------

export async function fetchRemoteVault(): Promise<Vault | null> {
  const { data, error } = await requireClient().from('vaults').select('data').maybeSingle();
  if (error) throw error;
  return (data?.data as Vault | undefined) ?? null;
}

export async function pushVault(vault: Vault) {
  if (!client || !(await userId())) return;
  const { error } = await client
    .from('vaults')
    .upsert({ user_id: await userId(), data: vault, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/**
 * Right after signing in on a device that already has a vault.
 * - 'ok': the server now has the same vault as this device
 * - { mismatch }: the server holds a different vault (created on another device).
 *   The UI asks for that vault's passphrase and calls adoptVault().
 */
export async function reconcileVault(): Promise<'ok' | { mismatch: Vault }> {
  const local = await getLocalVault();
  if (!local) throw new Error('No vault on this device');
  const remote = await fetchRemoteVault();
  if (!remote) {
    await pushVault(local);
    return 'ok';
  }
  if (remote.id !== local.id) return { mismatch: remote };
  if (remote.updatedAt > local.updatedAt) await saveLocalVault(remote);
  else if (local.updatedAt > remote.updatedAt) await pushVault(local);
  return 'ok';
}

// ---------- sync ----------

export function scheduleSync(delayMs = 1500) {
  if (!client || status.state === 'signed-out' || status.state === 'off') return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delayMs);
}

export function syncNow(): Promise<void> {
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
  if (!client || !store.unlocked) return;
  const uid = await userId();
  if (!uid) {
    setStatus({ state: 'signed-out' });
    return;
  }
  if (!navigator.onLine) {
    setStatus({ state: 'offline' });
    return;
  }
  setStatus({ state: 'syncing', error: undefined });
  try {
    const vaultState = await reconcileVault();
    if (vaultState !== 'ok') {
      setStatus({ state: 'vault-mismatch' });
      return;
    }
    const changed = await pull();
    await pushBlobs(uid);
    await push();
    if (changed) {
      await store.dedupeInbox();
      store.emit();
    }
    setStatus({ state: 'idle', lastSync: Date.now() });
  } catch (e) {
    console.error('Sync failed', e);
    setStatus({ state: navigator.onLine ? 'error' : 'offline', error: errorText(e) });
  }
}

function errorText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

async function pull(): Promise<boolean> {
  const c = requireClient();
  let cursor = (await getMeta<string>('lastPull')) ?? '1970-01-01T00:00:00Z';
  let changed = false;
  for (;;) {
    const { data, error } = await c
      .from('records')
      .select('id, updated_at, deleted, data, modified_at')
      .gt('modified_at', cursor)
      .order('modified_at')
      .limit(PAGE);
    if (error) throw error;
    for (const r of data) {
      const applied = await store.applyIncoming({
        id: r.id,
        updatedAt: Number(r.updated_at),
        deleted: r.deleted,
        data: r.data,
      });
      changed ||= applied;
      cursor = r.modified_at;
    }
    await setMeta('lastPull', cursor);
    if (data.length < PAGE) break;
  }
  return changed;
}

async function push() {
  const c = requireClient();
  const dirty = await db.records.where('dirty').equals(1).toArray();
  for (let i = 0; i < dirty.length; i += 200) {
    const chunk = dirty.slice(i, i + 200);
    const { error } = await c.from('records').upsert(
      chunk.map((r) => ({ id: r.id, updated_at: r.updatedAt, deleted: r.deleted, data: r.data })),
      { onConflict: 'id' },
    );
    if (error) throw error;
    await db.transaction('rw', db.records, async () => {
      for (const r of chunk) {
        const cur = await db.records.get(r.id);
        if (cur && cur.updatedAt === r.updatedAt) await db.records.update(r.id, { dirty: 0 });
      }
    });
  }
}

async function pushBlobs(uid: string) {
  const c = requireClient();
  const pending = await db.blobs.where('uploaded').equals(0).toArray();
  for (const b of pending) {
    const { error } = await c.storage
      .from(BUCKET)
      .upload(`${uid}/${b.id}`, new Blob([b.data]), { upsert: true, contentType: 'application/octet-stream' });
    if (error) throw error;
    await db.blobs.update(b.id, { uploaded: 1 });
  }
  const deletes = (await getMeta<string[]>('pendingBlobDeletes')) ?? [];
  if (deletes.length) {
    const { error } = await c.storage.from(BUCKET).remove(deletes.map((id) => `${uid}/${id}`));
    if (error) throw error;
    await setMeta('pendingBlobDeletes', []);
  }
}

/** Get encrypted image bytes: from this device, or else download and cache them. */
export async function getEncryptedBlob(id: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const local = await db.blobs.get(id);
  if (local) return local.data;
  if (!client) return null;
  const uid = await userId();
  if (!uid) return null;
  const { data, error } = await client.storage.from(BUCKET).download(`${uid}/${id}`);
  if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  await db.blobs.put({ id, data: bytes, uploaded: 1 });
  return bytes;
}

/** Sync when the app regains focus, comes back online, and every few minutes. */
export function startBackgroundSync() {
  store.onLocalChange = () => scheduleSync();
  const kick = () => scheduleSync(300);
  window.addEventListener('online', kick);
  window.addEventListener('focus', kick);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') kick();
  });
  setInterval(() => scheduleSync(0), 5 * 60_000);
  kick();
}
