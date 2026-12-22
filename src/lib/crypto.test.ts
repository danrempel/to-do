import { describe, expect, it } from 'vitest';
import {
  changeVaultPassphrase,
  createVault,
  decryptBytes,
  decryptJson,
  encryptBytes,
  encryptJson,
  generateRecoveryKey,
  normalizeRecoveryKey,
  replaceRecoveryKey,
  unlockVault,
  WrongSecretError,
} from './crypto';
import { isNewer } from './store';

const fast = { iterations: 1000 }; // keep tests quick; the app uses 600k

describe('vault', () => {
  it('unlocks with the passphrase and with the recovery key, giving the same data key', async () => {
    const { vault, key, recoveryKey } = await createVault('correct horse battery staple', fast);
    const secret = await encryptJson(key, { hello: 'world' }, 'rec-1');

    const k1 = await unlockVault(vault, 'correct horse battery staple', 'passphrase');
    const k2 = await unlockVault(vault, recoveryKey.toLowerCase().replace(/-/g, ' '), 'recovery');
    expect(await decryptJson(k1, secret, 'rec-1')).toEqual({ hello: 'world' });
    expect(await decryptJson(k2, secret, 'rec-1')).toEqual({ hello: 'world' });
  });

  it('rejects a wrong passphrase or recovery key', async () => {
    const { vault } = await createVault('right one', fast);
    await expect(unlockVault(vault, 'wrong one', 'passphrase')).rejects.toBeInstanceOf(WrongSecretError);
    await expect(unlockVault(vault, generateRecoveryKey(), 'recovery')).rejects.toBeInstanceOf(WrongSecretError);
  });

  it('session keys cannot be exported', async () => {
    const { key } = await createVault('pw', fast);
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow();
  });

  it('changing the passphrase keeps data readable and retires the old passphrase', async () => {
    const { vault, key, recoveryKey } = await createVault('old passphrase', fast);
    const ct = await encryptJson(key, [1, 2, 3], 'x');
    const updated = await changeVaultPassphrase(vault, 'old passphrase', 'passphrase', 'new passphrase', fast);

    await expect(unlockVault(updated, 'old passphrase', 'passphrase')).rejects.toBeInstanceOf(WrongSecretError);
    expect(await decryptJson(await unlockVault(updated, 'new passphrase', 'passphrase'), ct, 'x')).toEqual([1, 2, 3]);
    expect(await decryptJson(await unlockVault(updated, recoveryKey, 'recovery'), ct, 'x')).toEqual([1, 2, 3]);
  });

  it('a new recovery key replaces the old one', async () => {
    const { vault, recoveryKey: oldRk } = await createVault('pw', fast);
    const { vault: v2, recoveryKey: newRk } = await replaceRecoveryKey(vault, 'pw', fast);
    await expect(unlockVault(v2, oldRk, 'recovery')).rejects.toBeInstanceOf(WrongSecretError);
    await expect(unlockVault(v2, newRk, 'recovery')).resolves.toBeDefined();
  });
});

describe('record encryption', () => {
  it('round-trips bytes and binds ciphertext to its record id', async () => {
    const { key } = await createVault('pw', fast);
    const data = new Uint8Array([1, 2, 3, 250]);
    const ct = await encryptBytes(key, data, 'img-1');
    expect(await decryptBytes(key, ct, 'img-1')).toEqual(data);
    await expect(decryptBytes(key, ct, 'img-2')).rejects.toThrow();
  });

  it('detects tampering', async () => {
    const { key } = await createVault('pw', fast);
    const ct = await encryptBytes(key, new Uint8Array([9, 9, 9]), 'a');
    ct[ct.length - 1] ^= 1;
    await expect(decryptBytes(key, ct, 'a')).rejects.toThrow();
  });

  it('uses a fresh IV each time', async () => {
    const { key } = await createVault('pw', fast);
    const a = await encryptJson(key, 'same', 'id');
    const b = await encryptJson(key, 'same', 'id');
    expect(a).not.toEqual(b);
  });
});

describe('recovery key format', () => {
  it('is 52 base32 characters in groups of 4', () => {
    const rk = generateRecoveryKey();
    expect(rk).toMatch(/^([A-Z2-7]{4}-){12}[A-Z2-7]{4}$/);
    expect(normalizeRecoveryKey(rk)).toHaveLength(52);
  });
});

describe('last-writer-wins', () => {
  it('only accepts strictly newer versions', () => {
    expect(isNewer(5, undefined)).toBe(true);
    expect(isNewer(5, 4)).toBe(true);
    expect(isNewer(5, 5)).toBe(false);
    expect(isNewer(4, 5)).toBe(false);
  });
});
