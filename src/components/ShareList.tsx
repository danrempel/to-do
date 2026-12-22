import { useState } from 'react';
import { ErrorText, errorMessage, Modal } from './ui';
import { useStore } from '../lib/store';
import { usePushStatus } from '../lib/push';
import { NEEDS_SERVER, startSharing, stopSharing } from '../lib/listShare';
import { readListShare, shareLink } from '../lib/sharedList';
import type { ListEntity } from '../lib/types';

/** Make, copy or turn off a list's read-only link (sharedList.ts). */
export function ShareList({ listId, onClose }: { listId: string; onClose: () => void }) {
  const s = useStore();
  const list = s.get(listId) as ListEntity | undefined;
  const server = usePushStatus().on;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const share = readListShare(list?.share);
  const link = share ? shareLink(location.origin, share) : null;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Select the link and copy it yourself.");
    }
  }

  if (!list) return null;
  return (
    <Modal title="Share list" onClose={onClose}>
      {link ? (
        <>
          <p>
            Anyone with this link can see <strong>{list.name}</strong>: its open tasks, with their notes, dates and subtasks. They can't change
            anything, and the link opens this list and nothing else.
          </p>
          <label className="field">
            <span>Link</span>
            <input className="share-link" value={link} readOnly onFocus={(e) => e.target.select()} aria-label="Share link" />
          </label>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => void copy()}>
              {copied ? 'Copied' : 'Copy link'}
            </button>
            {'share' in navigator && (
              <button
                type="button"
                className="btn"
                onClick={() => void navigator.share({ title: list.name, url: link }).catch(() => {})}
              >
                Share…
              </button>
            )}
          </div>
          <p className="muted small">
            It updates as you change the list. The key is part of the link, so the server keeps only an encrypted copy. Attachments and
            completed tasks aren't shared.
          </p>
          <ErrorText error={error} />
          <p className="muted small">Turning it off, or deleting the list, stops this link for good. You can make a new one later.</p>
          <div className="row spread">
            <span />
            <button type="button" className="btn danger" disabled={busy} onClick={() => void run(() => stopSharing(list.id))}>
              {busy ? 'Turning off…' : 'Turn off link'}
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Make a read-only link to <strong>{list.name}</strong>. Anyone with it can see the list's open tasks, with their notes, dates and
            subtasks, but nothing else in your app.
          </p>
          <p className="muted small">
            The link carries a key made only for this list. The list is encrypted with it on this device, so the server keeps only an
            encrypted copy. You can turn the link off at any time. Attachments and completed tasks aren't shared.
          </p>
          {!server && <p className="hint">{NEEDS_SERVER}</p>}
          <ErrorText error={error} />
          <div className="row spread">
            <span />
            <button type="button" className="btn primary" disabled={busy || !server} onClick={() => void run(() => startSharing(list.id))}>
              {busy ? 'Making link…' : 'Create link'}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
