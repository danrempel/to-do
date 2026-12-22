import { db } from './db';
import { decryptBytes, encryptBytes, uuid, type Bytes } from './crypto';
import { store } from './store';
import { getEncryptedBlob } from './sync';
import type { AttachmentEntity } from './types';

/** Supabase's free plan caps uploads at 50 MB; encryption adds 28 bytes, so 25 MB leaves plenty of room. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_SIDE = 1600;
/** Backgrounds fill a whole screen, so they keep more detail. */
const BACKGROUND_SIDE = 2400;
const THUMB_SIDE = 256;

export class FileTooLargeError extends Error {
  constructor(name: string, size: number) {
    super(`"${name}" is ${formatBytes(size)}. The limit is ${formatBytes(MAX_FILE_BYTES)} per file.`);
    this.name = 'FileTooLargeError';
  }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2).replace(/\.?0+$/, '')} GB`;
}

export function isImage(att: Pick<AttachmentEntity, 'mime' | 'thumb'>): boolean {
  return att.mime.startsWith('image/') && !!att.thumb;
}

export function fileExtension(name: string): string {
  const m = /\.([a-z0-9]{1,6})$/i.exec(name);
  return m ? m[1].toUpperCase() : 'FILE';
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), type, quality),
  );
}

function draw(bmp: ImageBitmap, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

interface Prepared {
  bytes: Bytes;
  mime: string;
  name: string;
  width: number;
  height: number;
  thumb: string;
}

/**
 * Images the browser can decode get resized, compressed and a thumbnail. Returns null otherwise.
 * With `keepOriginal`, the file is kept exactly as it is and only gets a thumbnail.
 */
async function prepareImage(file: File, maxSide = MAX_SIDE, keepOriginal = false): Promise<Prepared | null> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return null;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return null; // e.g. HEIC on Windows: keep the original file instead
  }
  try {
    const main = draw(bmp, maxSide);
    let bytes: Bytes;
    let mime: string;
    let name = file.name || 'image';
    if (keepOriginal || file.type === 'image/gif') {
      bytes = new Uint8Array(await file.arrayBuffer()); // the original (and a GIF keeps its animation)
      mime = file.type;
    } else {
      const out = await canvasBlob(main, 'image/webp', 0.82);
      bytes = new Uint8Array(await out.arrayBuffer());
      mime = out.type || 'image/webp';
      if (mime === 'image/webp') name = name.replace(/\.[^.]+$/, '') + '.webp';
    }
    const thumb = await blobToDataUrl(await canvasBlob(draw(bmp, THUMB_SIDE), 'image/webp', 0.7));
    return { bytes, mime, name, width: main.width, height: main.height, thumb };
  } finally {
    bmp.close();
  }
}

/**
 * Encrypt and store any file on a task. Images are compressed first; everything else is kept
 * as-is. `keepOriginal` keeps images as they are too (imports, where the file may matter).
 */
export async function attachFile(taskId: string, file: File, { keepOriginal = false } = {}): Promise<AttachmentEntity> {
  const prepared: Prepared = (await prepareImage(file, MAX_SIDE, keepOriginal)) ?? {
    bytes: new Uint8Array(0),
    mime: file.type || 'application/octet-stream',
    name: file.name || 'file',
    width: 0,
    height: 0,
    thumb: '',
  };
  if (!prepared.thumb) {
    if (file.size > MAX_FILE_BYTES) throw new FileTooLargeError(prepared.name, file.size);
    prepared.bytes = new Uint8Array(await file.arrayBuffer());
  }
  if (prepared.bytes.length > MAX_FILE_BYTES) throw new FileTooLargeError(prepared.name, prepared.bytes.length);

  return storeAttachment(taskId, prepared);
}

/**
 * Encrypt and store a photo as a list's background. It is an attachment like any other (so it
 * syncs, backs up and counts toward storage the same way), marked as a background.
 */
export async function attachBackground(listId: string, file: File): Promise<AttachmentEntity> {
  const prepared = await prepareImage(file, BACKGROUND_SIDE);
  if (!prepared) throw new Error(`"${file.name}" isn't a picture this browser can open. Try a JPEG, PNG or WebP.`);
  if (prepared.bytes.length > MAX_FILE_BYTES) throw new FileTooLargeError(prepared.name, prepared.bytes.length);
  return storeAttachment(listId, prepared, 'background');
}

async function storeAttachment(taskId: string, prepared: Prepared, purpose?: 'background'): Promise<AttachmentEntity> {
  const id = uuid();
  await db.blobs.put({ id, data: await encryptBytes(store.getKey(), prepared.bytes, id), uploaded: 0 });
  const now = Date.now();
  return store.save<AttachmentEntity>({
    type: 'attachment',
    id,
    taskId,
    ...(purpose ? { purpose } : {}),
    name: prepared.name,
    mime: prepared.mime,
    size: prepared.bytes.length,
    width: prepared.width,
    height: prepared.height,
    thumb: prepared.thumb,
    createdAt: now,
    updatedAt: now,
  });
}

/** Decrypted file as an object URL (caller revokes it), or null if it is not available offline. */
export async function loadAttachmentUrl(att: AttachmentEntity): Promise<string | null> {
  const enc = await getEncryptedBlob(att.id);
  if (!enc) return null;
  const plain = await decryptBytes(store.getKey(), enc, att.id);
  return URL.createObjectURL(new Blob([plain], { type: att.mime }));
}

export function saveUrlAs(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Open a non-image attachment. PDFs open in a new tab (the tab is opened right away, inside the
 * click, so pop-up blockers allow it); other types download.
 */
export async function openAttachment(att: AttachmentEntity): Promise<void> {
  const isPdf = att.mime === 'application/pdf';
  const tab = isPdf ? window.open('', '_blank') : null;
  try {
    const url = await loadAttachmentUrl(att);
    if (!url) throw new Error('This file is not on this device yet, and sync is not available right now.');
    if (tab) tab.location.href = url;
    else saveUrlAs(url, att.name);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

const backgroundUrls = new Map<string, Promise<string | null>>();

/**
 * A list background as an object URL, decrypted once and then reused while the app is unlocked
 * (switching lists shouldn't decrypt a large photo every time). Null if it isn't available.
 */
export function backgroundUrl(att: AttachmentEntity): Promise<string | null> {
  let url = backgroundUrls.get(att.id);
  if (!url) {
    url = loadAttachmentUrl(att).catch(() => null);
    url.then((u) => u === null && backgroundUrls.delete(att.id)); // try again later, e.g. once online
    backgroundUrls.set(att.id, url);
  }
  return url;
}

/** Drop decrypted backgrounds from memory, for example when the app locks. */
export function forgetBackgrounds() {
  for (const url of backgroundUrls.values()) void url.then((u) => u && URL.revokeObjectURL(u));
  backgroundUrls.clear();
}

/** Total size of all attachments (what sync stores in Supabase file storage). */
export function attachmentUsage(): { count: number; bytes: number } {
  let count = 0;
  let bytes = 0;
  for (const e of store.all()) {
    if (e.type === 'attachment') {
      count++;
      bytes += e.size;
    }
  }
  return { count, bytes };
}
