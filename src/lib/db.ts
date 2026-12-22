import Dexie, { type Table } from 'dexie';
import type { WireRecord } from './types';

/** Local copy of an encrypted record. dirty = 1 means it still has to be pushed to the server. */
export interface LocalRecord extends WireRecord {
  dirty: 0 | 1;
}

/** Encrypted image bytes. uploaded = 0 means it still has to be uploaded. */
export interface BlobRow {
  id: string;
  data: Uint8Array<ArrayBuffer>;
  uploaded: 0 | 1;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

class AppDB extends Dexie {
  records!: Table<LocalRecord, string>;
  blobs!: Table<BlobRow, string>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super('todo-app');
    this.version(1).stores({
      records: 'id, dirty',
      blobs: 'id, uploaded',
      meta: 'key',
    });
  }
}

export const db = new AppDB();

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

export async function delMeta(key: string): Promise<void> {
  await db.meta.delete(key);
}
