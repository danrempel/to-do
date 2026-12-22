import { db, delMeta, getMeta, setMeta } from './db';
import {
  changeVaultPassphrase,
  createVault,
  decryptBytes,
  encryptBytes,
  encryptJson,
  replaceRecoveryKey,
  unlockVault,
  type SecretKind,
  type Vault,
} from './crypto';
import { store } from './store';

const VAULT = 'vault';
const REMEMBERED_KEY = 'rememberedKey';

export function getLocalVault(): Promise<Vault | undefined> {
  return getMeta<Vault>(VAULT);
}

export function saveLocalVault(v: Vault): Promise<void> {
  return setMeta(VAULT, v);
}

/** The data key, stored as a non-extractable CryptoKey: usable on this device but not readable by scripts. */
async function remember(key: CryptoKey, on: boolean) {
  if (on) await setMeta(REMEMBERED_KEY, key);
  else await delMeta(REMEMBERED_KEY);
}

export async function isRemembered(): Promise<boolean> {
  return (await getMeta(REMEMBERED_KEY)) !== undefined;
}

/** First run on this device: make a brand-new vault with an Inbox. */
export async function setupNewVault(passphrase: string, rememberKey: boolean): Promise<string> {
  const { vault, key, recoveryKey } = await createVault(passphrase);
  await saveLocalVault(vault);
  await remember(key, rememberKey);
  await store.open(key);
  await store.createList('Inbox', true);
  return recoveryKey;
}

/** Use an existing vault (from the server or a backup file) on a device that has none yet. */
export async function joinVault(vault: Vault, secret: string, kind: SecretKind, rememberKey: boolean) {
  const key = await unlockVault(vault, secret, kind);
  await saveLocalVault(vault);
  await remember(key, rememberKey);
  await store.open(key);
}

export async function unlock(secret: string, kind: SecretKind, rememberKey: boolean) {
  const vault = await getLocalVault();
  if (!vault) throw new Error('No vault on this device');
  const key = await unlockVault(vault, secret, kind);
  await remember(key, rememberKey);
  await store.open(key);
}

export async function tryAutoUnlock(): Promise<boolean> {
  const key = await getMeta<CryptoKey>(REMEMBERED_KEY);
  if (!key) return false;
  try {
    await store.open(key);
    return true;
  } catch {
    return false;
  }
}

/** Forget the key on this device. The passphrase is needed again to get in. */
export async function lock() {
  await delMeta(REMEMBERED_KEY);
  store.close();
}

export async function changePassphrase(current: string, next: string): Promise<Vault> {
  const vault = await getLocalVault();
  if (!vault) throw new Error('No vault');
  const updated = await changeVaultPassphrase(vault, current, 'passphrase', next);
  await saveLocalVault(updated);
  return updated;
}

export async function newRecoveryKey(passphrase: string): Promise<{ vault: Vault; recoveryKey: string }> {
  const vault = await getLocalVault();
  if (!vault) throw new Error('No vault');
  const result = await replaceRecoveryKey(vault, passphrase);
  await saveLocalVault(result.vault);
  return result;
}

/**
 * Switch this device to another vault (for example the one already on the server)
 * and re-encrypt all local data with that vault's key so nothing is lost.
 */
export async function adoptVault(other: Vault, secret: string, kind: SecretKind) {
  const newKey = await unlockVault(other, secret, kind);
  const oldKey = store.getKey();
  const local = await getLocalVault();
  if (local?.id === other.id) {
    await saveLocalVault(other);
    return;
  }
  const records = await db.records.toArray();
  for (const r of records) {
    if (r.deleted) {
      await db.records.put({ ...r, dirty: 1 });
      continue;
    }
    const entity = store.get(r.id);
    if (!entity) continue;
    await db.records.put({ ...r, data: await encryptJson(newKey, entity, r.id), dirty: 1 });
  }
  const blobs = await db.blobs.toArray();
  for (const b of blobs) {
    try {
      const plain = await decryptBytes(oldKey, b.data, b.id);
      await db.blobs.put({ id: b.id, data: await encryptBytes(newKey, plain, b.id), uploaded: 0 });
    } catch {
      await db.blobs.delete(b.id);
    }
  }
  await saveLocalVault(other);
  if (await isRemembered()) await remember(newKey, true);
  await delMeta('lastPull');
  await store.open(newKey);
}
