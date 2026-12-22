import { strToU8, zipSync } from 'fflate';
import { db, getMeta, setMeta } from './db';
import { decryptBytes, decryptJson, encryptBytes, unlockVault, type Bytes, type SecretKind } from './crypto';
import { store } from './store';
import { getEncryptedBlob } from './sync';
import { getLocalVault, joinVault } from './vault';
import { decodeBackup, encodeBackup, type BackupContents } from './backupFormat';
import { fileExtension } from './attachments';
import { readChecklist } from './checklist';
import { sectionOf } from './sections';
import type { Entity } from './types';

/*
 * Encrypted backup file: the vault (wrapped key) plus every encrypted record and attachment.
 * It can be opened with your passphrase or recovery key, on any device, with or without a server.
 * File format: see backupFormat.ts.
 */

export interface BackupSettings {
  intervalDays: number;
  keep: number;
}

const DEFAULT_SETTINGS: BackupSettings = { intervalDays: 1, keep: 14 };
const FILE_PREFIX = 'todo-backup-';

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

export function backupFileName(): string {
  return `${FILE_PREFIX}${stamp()}.zip`;
}

export async function buildEncryptedBackup(): Promise<Blob> {
  const vault = await getLocalVault();
  if (!vault) throw new Error('No vault');
  const records = (await db.records.toArray()).map(({ id, updatedAt, deleted, data }) => ({ id, updatedAt, deleted, data }));
  const blobs = new Map<string, Bytes>();
  for (const r of records) {
    if (r.deleted || store.get(r.id)?.type !== 'attachment') continue;
    const bytes = await getEncryptedBlob(r.id); // downloads files not yet on this device, if sync is set up
    if (bytes) blobs.set(r.id, bytes);
  }
  const zip = encodeBackup({ createdAt: Date.now(), vault, records, blobs });
  return new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

export async function markBackedUp() {
  await setMeta('lastBackupAt', Date.now());
}

export async function lastBackupAt(): Promise<number | undefined> {
  return getMeta<number>('lastBackupAt');
}

export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadEncryptedBackup() {
  downloadFile(await buildEncryptedBackup(), backupFileName());
  await markBackedUp();
}

/** Reads both the current .zip backups and older .json ones. */
export async function readBackupFile(file: File): Promise<BackupContents> {
  return decodeBackup(new Uint8Array(await file.arrayBuffer()));
}

/**
 * Restore or merge a backup. Newer versions win, record by record, so restoring an old
 * backup never overwrites newer changes. If this device has no vault yet, it adopts the
 * backup's vault (same passphrase and recovery key as when the backup was made).
 */
export async function importBackup(
  bf: BackupContents,
  secret: string,
  kind: SecretKind,
  rememberKey = false,
): Promise<number> {
  const fileKey = await unlockVault(bf.vault, secret, kind);
  if (!(await getLocalVault())) await joinVault(bf.vault, secret, kind, rememberKey);
  const local = await getLocalVault();
  const sameVault = local?.id === bf.vault.id;
  const myKey = store.getKey();
  let changed = 0;

  for (const r of bf.records) {
    if (sameVault) {
      if (await store.applyIncoming(r, 1)) changed++;
    } else {
      let entity: Entity | null = null;
      if (!r.deleted) {
        try {
          entity = await decryptJson<Entity>(fileKey, r.data, r.id);
        } catch {
          continue;
        }
      }
      if (await store.mergeForeign(r.id, r.updatedAt, entity)) changed++;
    }
  }
  for (const [id, enc] of bf.blobs) {
    if (store.get(id)?.type !== 'attachment' || (await db.blobs.get(id))) continue;
    const data = sameVault ? enc : await encryptBytes(myKey, await decryptBytes(fileKey, enc, id), id);
    await db.blobs.put({ id, data, uploaded: 0 });
  }
  await store.dedupeInbox();
  store.emit();
  store.onLocalChange?.();
  return changed;
}

// ---------- readable (unencrypted) export ----------

function safeName(s: string): string {
  return s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 80) || 'untitled';
}

export async function downloadPlainExport() {
  const files: Record<string, Uint8Array> = {};
  // in sidebar order: the Inbox, lists without a section, then each section's lists
  const sections = store.sections();
  const lists = [...store.lists().filter((l) => l.isInbox), ...store.listsIn(null), ...sections.flatMap((x) => store.listsIn(x.id))];
  const sectionName = (l: (typeof lists)[number]) => sections.find((x) => x.id === sectionOf(l, sections))?.name ?? null;
  const tasks = store.tasks();
  let md = '# Todo export\n\n';
  const json = {
    exportedAt: new Date().toISOString(),
    lists: lists.map((l) => ({ id: l.id, name: l.name, color: l.color, isInbox: !!l.isInbox, section: sectionName(l) })),
    tasks: [] as unknown[],
  };
  for (const list of lists) {
    md += `## ${sectionName(list) ? `${sectionName(list)} / ` : ''}${list.name}\n\n`;
    for (const t of tasks.filter((t) => t.listId === list.id)) {
      const atts = store.attachmentsFor(t.id);
      const attFiles: string[] = [];
      for (const a of atts) {
        const enc = await getEncryptedBlob(a.id);
        if (!enc) continue;
        const base = safeName(a.name.replace(/\.[^.]+$/, ''));
        const path = `attachments/${safeName(t.title)}/${base}-${a.id.slice(0, 8)}.${fileExtension(a.name).toLowerCase()}`;
        files[path] = await decryptBytes(store.getKey(), enc, a.id);
        attFiles.push(path);
      }
      md += `- [${t.done ? 'x' : ' '}] ${t.important ? '(!) ' : ''}${t.title}${t.due ? ` (due ${t.due}${t.dueTime ? ' ' + t.dueTime : ''})` : ''}\n`;
      if (t.notes) md += t.notes.split('\n').map((l) => `    ${l}`).join('\n') + '\n';
      for (const sub of readChecklist(t.checklist)) md += `    - [${sub.done ? 'x' : ' '}] ${sub.text}\n`;
      for (const f of attFiles) md += `    - [${f.split('/').pop()}](${encodeURI(f)})\n`;
      json.tasks.push({
        id: t.id,
        list: list.name,
        title: t.title,
        notes: t.notes,
        due: t.due,
        dueTime: t.dueTime,
        done: t.done,
        important: !!t.important,
        subtasks: readChecklist(t.checklist).map(({ text, done }) => ({ text, done })),
        repeat: t.repeat ?? null,
        created: new Date(t.createdAt).toISOString(),
        attachments: attFiles,
      });
    }
    md += '\n';
  }
  files['todos.md'] = strToU8(md);
  files['todos.json'] = strToU8(JSON.stringify(json, null, 2));
  const zip = zipSync(files);
  downloadFile(new Blob([zip], { type: 'application/zip' }), `todo-export-${stamp()}.zip`);
}

// ---------- automatic backups to a folder (Chrome / Edge on Windows) ----------

declare global {
  interface Window {
    showDirectoryPicker?: (opts?: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }
  interface FileSystemHandle {
    queryPermission?(opts: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
    requestPermission?(opts: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  }
}

export function folderBackupSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export async function getBackupSettings(): Promise<BackupSettings> {
  return { ...DEFAULT_SETTINGS, ...((await getMeta<BackupSettings>('backupSettings')) ?? {}) };
}

export async function saveBackupSettings(s: BackupSettings) {
  await setMeta('backupSettings', s);
}

export async function getBackupFolder(): Promise<FileSystemDirectoryHandle | undefined> {
  return getMeta<FileSystemDirectoryHandle>('backupDir');
}

export async function chooseBackupFolder(): Promise<FileSystemDirectoryHandle> {
  const dir = await window.showDirectoryPicker!({ id: 'todo-backups', mode: 'readwrite' });
  await setMeta('backupDir', dir);
  return dir;
}

export async function clearBackupFolder() {
  await setMeta('backupDir', undefined);
}

export type AutoBackupResult = 'done' | 'not-due' | 'no-folder' | 'needs-permission' | 'error';

/**
 * Write a backup into the chosen folder if one is due. Pass interactive = true from a
 * click handler so the browser may ask for folder permission again.
 */
export async function runFolderBackup(opts: { force?: boolean; interactive?: boolean } = {}): Promise<AutoBackupResult> {
  const dir = await getBackupFolder();
  if (!dir) return 'no-folder';
  const settings = await getBackupSettings();
  const last = (await lastBackupAt()) ?? 0;
  if (!opts.force && Date.now() - last < settings.intervalDays * 86_400_000) return 'not-due';

  let perm = (await dir.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
  if (perm !== 'granted' && opts.interactive) perm = (await dir.requestPermission?.({ mode: 'readwrite' })) ?? 'denied';
  if (perm !== 'granted') return 'needs-permission';

  try {
    const name = backupFileName();
    const handle = await dir.getFileHandle(name, { create: true });
    const w = await handle.createWritable();
    await w.write(await buildEncryptedBackup());
    await w.close();
    await markBackedUp();

    // keep only the newest N backups
    const names: string[] = [];
    for await (const [n, h] of dir as unknown as AsyncIterable<[string, FileSystemHandle]>) {
      if (h.kind === 'file' && n.startsWith(FILE_PREFIX) && /\.(zip|json)$/.test(n)) names.push(n);
    }
    // newest first by the timestamp in the name, whatever the extension
    names.sort((x, y) => y.replace(/\.\w+$/, '').localeCompare(x.replace(/\.\w+$/, '')));
    for (const old of names.slice(settings.keep)) await dir.removeEntry(old);
    return 'done';
  } catch (e) {
    console.error('Folder backup failed', e);
    return 'error';
  }
}
