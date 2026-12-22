/**
 * Backup file formats. Both contain only encrypted data plus the vault (wrapped key).
 *
 * v2 (current): a .zip with
 *   backup.json   { format, v: 2, createdAt, vault, records }
 *   blobs/<id>    raw encrypted attachment bytes (stored uncompressed: ciphertext doesn't compress)
 * v1 (older):   one .json file with attachments as base64 inside. Still readable.
 */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { fromB64, type Bytes, type Vault } from './crypto';
import type { WireRecord } from './types';

export const BACKUP_FORMAT = 'todo-app-backup';

export interface BackupContents {
  createdAt: number;
  vault: Vault;
  records: WireRecord[];
  blobs: Map<string, Bytes>;
}

const ID = /^[0-9a-f-]{36}$/i;

export function encodeBackup(c: BackupContents): Uint8Array {
  const files: Zippable = {
    'backup.json': strToU8(
      JSON.stringify({ format: BACKUP_FORMAT, v: 2, createdAt: c.createdAt, vault: c.vault, records: c.records }),
    ),
  };
  for (const [id, data] of c.blobs) files[`blobs/${id}`] = [data, { level: 0 }];
  return zipSync(files, { level: 6 });
}

function notABackup(): Error {
  return new Error('That file is not a backup from this app.');
}

function checkHeader(h: { format?: unknown; vault?: unknown; records?: unknown }) {
  if (h?.format !== BACKUP_FORMAT || !h.vault || !Array.isArray(h.records)) throw notABackup();
}

export function decodeBackup(bytes: Uint8Array): BackupContents {
  // zip files start with "PK"
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(bytes);
    } catch {
      throw notABackup();
    }
    if (!files['backup.json']) throw notABackup();
    const header = JSON.parse(strFromU8(files['backup.json']));
    checkHeader(header);
    const blobs = new Map<string, Bytes>();
    for (const [path, data] of Object.entries(files)) {
      const id = path.startsWith('blobs/') ? path.slice(6) : '';
      // copy: the unzipped bytes may be a view into the whole archive
      if (ID.test(id)) blobs.set(id, data.slice() as Bytes);
    }
    return { createdAt: header.createdAt, vault: header.vault, records: header.records, blobs };
  }

  let parsed: { format?: unknown; vault?: Vault; records?: WireRecord[]; createdAt?: number; blobs?: { id: string; data: string }[] };
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw notABackup();
  }
  checkHeader(parsed);
  const blobs = new Map<string, Bytes>();
  for (const b of parsed.blobs ?? []) if (ID.test(b.id)) blobs.set(b.id, fromB64(b.data));
  return { createdAt: parsed.createdAt ?? 0, vault: parsed.vault!, records: parsed.records!, blobs };
}
