import { describe, expect, it } from 'vitest';
import { decodeBackup, encodeBackup, type BackupContents } from './backupFormat';
import { createVault, toB64, randomBytes } from './crypto';

const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';

/** Random (incompressible) bytes, like real ciphertext. getRandomValues fills at most 64 KB per call. */
function randomBlob(n: number) {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 65_536) out.set(randomBytes(Math.min(65_536, n - i)), i);
  return out;
}

async function sample(): Promise<BackupContents> {
  const { vault } = await createVault('pw', { iterations: 1000 });
  return {
    createdAt: 123,
    vault,
    records: [
      { id: ID1, updatedAt: 1, deleted: false, data: 'abc' },
      { id: ID2, updatedAt: 2, deleted: true, data: '' },
    ],
    blobs: new Map([[ID1, randomBlob(300_000)]]),
  };
}

describe('backup format', () => {
  it('round-trips the zip format (v2) with large binary attachments', async () => {
    const c = await sample();
    const zip = encodeBackup(c);
    expect(zip[0]).toBe(0x50); // "PK"
    // stored uncompressed, so the archive is about the size of the attachment, not 33% bigger
    expect(zip.length).toBeLessThan(310_000);
    const back = decodeBackup(zip);
    expect(back.vault).toEqual(c.vault);
    expect(back.records).toEqual(c.records);
    expect(back.blobs.get(ID1)).toEqual(c.blobs.get(ID1));
    // a standalone copy, not a view into the whole archive
    expect(back.blobs.get(ID1)!.buffer.byteLength).toBe(300_000);
  });

  it('still reads old .json backups (v1)', async () => {
    const c = await sample();
    const v1 = JSON.stringify({
      format: 'todo-app-backup',
      v: 1,
      createdAt: 5,
      vault: c.vault,
      records: c.records,
      blobs: [{ id: ID1, data: toB64(c.blobs.get(ID1)!) }],
    });
    const back = decodeBackup(new TextEncoder().encode(v1));
    expect(back.records).toEqual(c.records);
    expect(back.blobs.get(ID1)).toEqual(c.blobs.get(ID1));
  });

  it('rejects files that are not backups', () => {
    expect(() => decodeBackup(new TextEncoder().encode('{"hello":1}'))).toThrow(/not a backup/);
    expect(() => decodeBackup(new TextEncoder().encode('not json'))).toThrow(/not a backup/);
    expect(() => decodeBackup(new Uint8Array([0x50, 0x4b, 1, 2, 3]))).toThrow(/not a backup/);
  });
});
