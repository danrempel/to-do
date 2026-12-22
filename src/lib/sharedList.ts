/**
 * Share a list by link: the format of the shared copy, its link and its encryption (pure, tested).
 *
 * Each share has its own random 256-bit AES-GCM key, made for that share alone and never the
 * vault's data key. The copy (open tasks only, no attachments) is encrypted with it and kept on
 * the reminder server (worker/index.ts) under a random id. The link carries the id and the key
 * after "#", which browsers never send to a server, so the server holds only ciphertext and the
 * link opens this one copy and nothing else. listShare.ts keeps the copy up to date.
 */
import { b64uDecode, b64uEncode } from './base64url';
import { decryptJson, encryptJson, randomBytes } from './crypto';
import { importantFirst, listOrder } from './dates';
import { readChecklist } from './checklist';
import { readRepeat } from './repeat';
import { isNotesList } from './notes';
import type { ListEntity, Repeat, TaskEntity } from './types';

/** Kept on the list record (encrypted and synced like the rest), so every device can update the copy. */
export interface ListShare {
  /** The share's id on the server: 16 random bytes, base64url. */
  id: string;
  /** The share's own AES-256 key: 32 random bytes, base64url. */
  key: string;
}

export interface SharedTask {
  title: string;
  notes?: string;
  due?: string;
  dueTime?: string;
  important?: true;
  repeat?: Repeat;
  checklist?: { text: string; done: boolean }[];
}

/** What a link shows. Bump v for changes; the page keeps reading older versions. */
export interface SharedList {
  v: 1;
  name: string;
  color: string;
  icon?: string;
  notes?: true;
  /** When this copy was made (ms). */
  at: number;
  tasks: SharedTask[];
}

const ID = /^[A-Za-z0-9_-]{22}$/;
const KEY = /^[A-Za-z0-9_-]{43}$/;

export function newListShare(): ListShare {
  return { id: b64uEncode(randomBytes(16)), key: b64uEncode(randomBytes(32)) };
}

/** A list's share, or null when it has none (or a damaged one). */
export function readListShare(raw: unknown): ListShare | null {
  const s = raw as Partial<ListShare> | null | undefined;
  return s && typeof s.id === 'string' && ID.test(s.id) && typeof s.key === 'string' && KEY.test(s.key) ? { id: s.id, key: s.key } : null;
}

/** The page that shows a shared list. The key goes after "#", so it never reaches a server. */
export function shareLink(origin: string, share: ListShare): string {
  return `${origin}/shared#${share.id}.${share.key}`;
}

/** The share in a link's "#" part (location.hash), or null. */
export function shareFromHash(hash: string): ListShare | null {
  const [id, key] = hash.replace(/^#/, '').split('.');
  return readListShare({ id, key });
}

/** The copy of a list that its link shows: its open tasks in the order the list shows them. */
export function snapshotList(list: ListEntity, tasks: TaskEntity[], now = Date.now()): SharedList {
  const open = tasks.filter((t) => t.listId === list.id && !t.done && !t.trashedAt).sort(importantFirst(listOrder(list)));
  const note = isNotesList(list);
  return {
    v: 1,
    name: list.name,
    color: list.color,
    ...(list.icon ? { icon: list.icon } : {}),
    ...(note ? { notes: true as const } : {}),
    at: now,
    tasks: open.map((t) => {
      const repeat = note ? null : readRepeat(t.repeat);
      const checklist = readChecklist(t.checklist).map((c) => ({ text: c.text, done: c.done }));
      return {
        title: t.title,
        ...(t.notes ? { notes: t.notes } : {}),
        ...(t.due ? { due: t.due, ...(t.dueTime ? { dueTime: t.dueTime } : {}) } : {}),
        ...(t.important ? { important: true as const } : {}),
        ...(repeat ? { repeat } : {}),
        ...(checklist.length ? { checklist } : {}),
      };
    }),
  };
}

/**
 * What the copy is made from, without content (record ids and times): when it changes, the copy
 * is sent again. Kept in localStorage, so it must not say anything about the tasks themselves.
 */
export function shareFingerprint(list: ListEntity, tasks: TaskEntity[]): string {
  const parts = tasks
    .filter((t) => t.listId === list.id && !t.done && !t.trashedAt)
    .map((t) => `${t.id}:${t.updatedAt}`)
    .sort();
  return `${list.updatedAt}|${parts.join(',')}`;
}

async function shareKey(share: ListShare, usage: KeyUsage): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', b64uDecode(share.key), 'AES-GCM', false, [usage]);
}

// the share id is bound in as additional data, so a copy can't be passed off under another link
const aad = (share: ListShare) => `share:${share.id}`;

export async function encryptSharedList(share: ListShare, list: SharedList): Promise<string> {
  return encryptJson(await shareKey(share, 'encrypt'), list, aad(share));
}

/** Throws when the key doesn't fit (a damaged or altered link or copy). */
export async function decryptSharedList(share: ListShare, data: string): Promise<SharedList> {
  const list = await decryptJson<SharedList>(await shareKey(share, 'decrypt'), data, aad(share));
  if (!list || list.v !== 1 || !Array.isArray(list.tasks)) throw new Error('This shared list was made by a newer version of the app.');
  return list;
}
