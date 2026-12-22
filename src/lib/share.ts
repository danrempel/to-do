/**
 * Share to Todo: the app is a share target (vite.config.ts, manifest share_target), so links,
 * text and files shared from other apps arrive here and become a new task.
 *
 * The service worker (public/push-sw.js) receives the share and hands it straight to the page
 * with postMessage. It is kept in memory only, never written to storage unencrypted: the shared
 * files are encrypted like any attachment when the task is saved, and dropped if it isn't.
 */
import { useSyncExternalStore } from 'react';

export interface SharedItem {
  title: string;
  text: string;
  url: string;
  files: File[];
}

const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/i;
const MAX_TITLE = 200;

/** The link in a share: the url field, or else the first link in the text. */
export function sharedLink(share: Pick<SharedItem, 'text' | 'url'>): string {
  return share.url.trim() || (share.text.match(URL_IN_TEXT)?.[0] ?? '');
}

/**
 * A task title and notes from a share. Apps fill the fields differently: a browser sends the
 * page title and its address (sometimes inside the text), a notes app sends just text, a gallery
 * just files. The title is the shared title, or else the text's first line, or else the link
 * or the first file's name; everything else goes to the notes, with the link on its own line.
 */
export function taskFromShare(share: SharedItem): { title: string; notes: string } {
  const link = sharedLink(share);
  // the text without the link, which goes on its own line at the end
  const text = (link ? share.text.replace(link, '') : share.text)
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  let title = share.title.trim();
  let rest = text;
  if (!title && text) {
    const [first, ...others] = text.split('\n');
    title = first;
    rest = others.join('\n').trim();
  }
  if (!title) title = link || share.files[0]?.name.replace(/\.[^.]+$/, '') || 'Shared item';
  if (rest === title) rest = ''; // some apps send the same words as title and text
  if (title.length > MAX_TITLE) {
    rest = [title, rest].filter(Boolean).join('\n\n');
    title = title.slice(0, MAX_TITLE - 1).trimEnd() + '…';
  }
  const notes = [rest, link && link !== title ? link : ''].filter(Boolean).join('\n\n');
  return { title, notes };
}

// ---------- receiving a share from the service worker ----------

interface ShareState {
  share: SharedItem | null;
  /** The app was opened by a share that didn't arrive. */
  failed: boolean;
}

let state: ShareState = { share: null, failed: false };
const listeners = new Set<() => void>();
function setState(next: ShareState) {
  state = next;
  listeners.forEach((l) => l());
}

export function usePendingShare(): ShareState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function clearShare() {
  setState({ share: null, failed: false });
}

/**
 * Called at startup. When the app was opened by a share (the service worker redirects to
 * /?share=1), ask the service worker for the shared item. This runs before unlocking: the item
 * waits in memory until the app is unlocked.
 */
export function startShareReceiver() {
  const params = new URLSearchParams(location.search);
  if (!params.has('share')) return;
  params.delete('share');
  const rest = params.toString();
  history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : ''));
  if (!('serviceWorker' in navigator)) return;

  const giveUp = setTimeout(() => setState({ share: null, failed: true }), 10_000);
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
    const d = e.data;
    if (d?.type === 'share-failed') {
      clearTimeout(giveUp);
      setState({ share: null, failed: true });
    }
    if (d?.type !== 'share') return;
    clearTimeout(giveUp);
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    setState({
      share: {
        title: str(d.title),
        text: str(d.text),
        url: str(d.url),
        files: Array.isArray(d.files) ? d.files.filter((f: unknown): f is File => f instanceof File) : [],
      },
      failed: false,
    });
  });
  void navigator.serviceWorker.ready.then((reg) => {
    (navigator.serviceWorker.controller ?? reg.active)?.postMessage({ type: 'share-ready' });
  });
}
