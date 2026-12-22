import { useState, type FormEvent } from 'react';
import { ErrorText, errorMessage, Icon, Modal } from './ui';
import { useStore } from '../lib/store';
import { attachFile, formatBytes, MAX_FILE_BYTES } from '../lib/attachments';
import { taskFromShare, type SharedItem } from '../lib/share';

/** A new task from something shared to the app: title and notes filled in, files attached. */
export function ShareSheet({
  share,
  failed,
  onDone,
}: {
  share: SharedItem | null;
  failed: boolean;
  /** Called with the new task's id, or null when cancelled. */
  onDone: (taskId: string | null) => void;
}) {
  if (!share) {
    return failed ? (
      <Modal title="Share to Todo" onClose={() => onDone(null)}>
        <p>The shared item didn't arrive. Please try sharing it again.</p>
        <div className="row">
          <button className="btn primary" onClick={() => onDone(null)}>
            OK
          </button>
        </div>
      </Modal>
    ) : null;
  }
  return <ShareForm share={share} onDone={onDone} />;
}

function ShareForm({ share, onDone }: { share: SharedItem; onDone: (taskId: string | null) => void }) {
  const s = useStore();
  const [initial] = useState(() => taskFromShare(share));
  const [title, setTitle] = useState(initial.title);
  const [notes, setNotes] = useState(initial.notes);
  const [listId, setListId] = useState(() => s.inbox()?.id ?? '');
  const [files, setFiles] = useState(share.files);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lists = s.lists();

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const task = await s.createTask({ title: title.trim() || 'Untitled', notes: notes.trim(), listId: listId || s.inbox()!.id });
      const problems: string[] = [];
      for (const f of files) {
        try {
          await attachFile(task.id, f);
        } catch (err) {
          problems.push(errorMessage(err));
        }
      }
      if (problems.length) alert(`The task was saved, but some files couldn't be attached:\n\n${problems.join('\n')}`);
      onDone(task.id);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="New task from share" onClose={() => !busy && onDone(null)}>
      <form onSubmit={save} className="share-form">
        <label className="field">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus enterKeyHint="done" />
        </label>
        <label className="field">
          <span>Notes</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={Math.min(8, Math.max(3, notes.split('\n').length + 1))} />
        </label>
        <label className="field">
          <span>List</span>
          <select value={listId} onChange={(e) => setListId(e.target.value)}>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        {files.length > 0 && (
          <div className="field">
            <span>Attachments</span>
            <ul className="share-files">
              {files.map((f, i) => (
                <li key={i} className={f.size > MAX_FILE_BYTES ? 'too-big' : ''}>
                  <Icon name="clip" size={16} />
                  <span className="share-file-name">{f.name}</span>
                  <span className="muted small">
                    {f.size > MAX_FILE_BYTES ? `too large (limit ${formatBytes(MAX_FILE_BYTES)})` : formatBytes(f.size)}
                  </span>
                  <button
                    type="button"
                    className="icon-btn small"
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                    aria-label={`Don't attach "${f.name}"`}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ErrorText error={error} />
        <div className="row">
          <button className="btn primary" disabled={busy}>
            {busy ? 'Saving…' : 'Add task'}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => onDone(null)}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
