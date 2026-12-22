/**
 * End-to-end encryption.
 *
 * - A random 256-bit AES-GCM "data key" encrypts every record and image.
 * - The data key is stored only in wrapped (encrypted) form, inside the vault:
 *     once with a key derived from your passphrase (PBKDF2-SHA256, 600k rounds)
 *     once with a key derived from your recovery key
 * - The passphrase and the unwrapped data key never leave the device.
 */

export type Bytes = Uint8Array<ArrayBuffer>;

const te = new TextEncoder();
const td = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const PASSPHRASE_ITERATIONS = 600_000;
const RECOVERY_ITERATIONS = 100_000; // recovery keys are 260 random bits, so fewer rounds are fine

export function randomBytes(n: number): Bytes {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

export function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

export function fromB64(b64: string): Bytes {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function uuid(): string {
  return globalThis.crypto.randomUUID();
}

// ---------- vault ----------

export interface WrappedKey {
  iv: string;
  data: string;
}

export interface KeySlot {
  salt: string;
  iterations: number;
  wrapped: WrappedKey;
}

export interface Vault {
  v: 1;
  /** Random id so two devices can tell whether they share the same vault. */
  id: string;
  createdAt: number;
  updatedAt: number;
  pass: KeySlot;
  recovery: KeySlot;
}

export function normalizePassphrase(p: string): string {
  return p.normalize('NFKC');
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function normalizeRecoveryKey(k: string): string {
  return k.toUpperCase().replace(/[^A-Z2-7]/g, '');
}

/** 32 random bytes as base32, in dash-separated groups of 4 (52 characters). */
export function generateRecoveryKey(): string {
  const bytes = randomBytes(32);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join('-');
}

async function deriveKek(secret: string, salt: Bytes, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', te.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
}

async function makeSlot(dek: CryptoKey, secret: string, iterations: number): Promise<KeySlot> {
  const salt = randomBytes(16);
  const kek = await deriveKek(secret, salt, iterations);
  const iv = randomBytes(12);
  const wrapped = await subtle().wrapKey('raw', dek, kek, { name: 'AES-GCM', iv });
  return {
    salt: toB64(salt),
    iterations,
    wrapped: { iv: toB64(iv), data: toB64(new Uint8Array(wrapped)) },
  };
}

async function openSlot(slot: KeySlot, secret: string, extractable: boolean): Promise<CryptoKey> {
  const kek = await deriveKek(secret, fromB64(slot.salt), slot.iterations);
  try {
    return await subtle().unwrapKey(
      'raw',
      fromB64(slot.wrapped.data),
      kek,
      { name: 'AES-GCM', iv: fromB64(slot.wrapped.iv) },
      { name: 'AES-GCM', length: 256 },
      extractable,
      ['encrypt', 'decrypt'],
    );
  } catch {
    throw new WrongSecretError();
  }
}

export class WrongSecretError extends Error {
  constructor() {
    super('That passphrase or recovery key is not correct.');
    this.name = 'WrongSecretError';
  }
}

async function toNonExtractable(dek: CryptoKey): Promise<CryptoKey> {
  const raw = await subtle().exportKey('raw', dek);
  return subtle().importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export interface NewVault {
  vault: Vault;
  /** Non-extractable data key for this session. */
  key: CryptoKey;
  recoveryKey: string;
}

export async function createVault(
  passphrase: string,
  opts: { iterations?: number } = {},
): Promise<NewVault> {
  const dek = await subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const recoveryKey = generateRecoveryKey();
  const now = Date.now();
  const vault: Vault = {
    v: 1,
    id: uuid(),
    createdAt: now,
    updatedAt: now,
    pass: await makeSlot(dek, normalizePassphrase(passphrase), opts.iterations ?? PASSPHRASE_ITERATIONS),
    recovery: await makeSlot(dek, normalizeRecoveryKey(recoveryKey), opts.iterations ?? RECOVERY_ITERATIONS),
  };
  return { vault, key: await toNonExtractable(dek), recoveryKey };
}

export type SecretKind = 'passphrase' | 'recovery';

export function unlockVault(
  vault: Vault,
  secret: string,
  kind: SecretKind,
  extractable = false,
): Promise<CryptoKey> {
  return kind === 'passphrase'
    ? openSlot(vault.pass, normalizePassphrase(secret), extractable)
    : openSlot(vault.recovery, normalizeRecoveryKey(secret), extractable);
}

export async function changeVaultPassphrase(
  vault: Vault,
  current: string,
  currentKind: SecretKind,
  next: string,
  opts: { iterations?: number } = {},
): Promise<Vault> {
  const dek = await unlockVault(vault, current, currentKind, true);
  return {
    ...vault,
    updatedAt: Date.now(),
    pass: await makeSlot(dek, normalizePassphrase(next), opts.iterations ?? PASSPHRASE_ITERATIONS),
  };
}

export async function replaceRecoveryKey(
  vault: Vault,
  passphrase: string,
  opts: { iterations?: number } = {},
): Promise<{ vault: Vault; recoveryKey: string }> {
  const dek = await unlockVault(vault, passphrase, 'passphrase', true);
  const recoveryKey = generateRecoveryKey();
  return {
    recoveryKey,
    vault: {
      ...vault,
      updatedAt: Date.now(),
      recovery: await makeSlot(dek, normalizeRecoveryKey(recoveryKey), opts.iterations ?? RECOVERY_ITERATIONS),
    },
  };
}

// ---------- data encryption ----------
// Each ciphertext is iv (12 bytes) || AES-GCM output. The record id is bound in as
// additional authenticated data, so ciphertexts cannot be swapped between records.

export async function encryptBytes(key: CryptoKey, plain: Bytes, aad: string): Promise<Bytes> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, key, plain),
  );
  const out = new Uint8Array(12 + ct.length);
  out.set(iv, 0);
  out.set(ct, 12);
  return out;
}

export async function decryptBytes(key: CryptoKey, data: Bytes, aad: string): Promise<Bytes> {
  const iv = data.slice(0, 12);
  const ct = data.slice(12);
  return new Uint8Array(
    await subtle().decrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, key, ct),
  );
}

export async function encryptJson(key: CryptoKey, value: unknown, aad: string): Promise<string> {
  return toB64(await encryptBytes(key, te.encode(JSON.stringify(value)), aad));
}

export async function decryptJson<T>(key: CryptoKey, data: string, aad: string): Promise<T> {
  return JSON.parse(td.decode(await decryptBytes(key, fromB64(data), aad))) as T;
}
