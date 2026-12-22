import { useState } from 'react';
import { useStore } from '../lib/store';
import { stopSharing } from '../lib/listShare';
import { readListShare, shareLink } from '../lib/sharedList';
import { ErrorText, errorMessage, Icon } from './ui';
import { ListIcon } from './ListIcon';
import type { View } from '../lib/nav';
import type { ListEntity } from '../lib/types';

/** Every list shared by link, with its link to copy and a way to turn it off (sharedList.ts). */
export function SharedView({ onMenu, onView }: { onMenu: () => void; onView: (v: View) => void }) {
  const s = useStore();
  const shared = s.lists().filter((l) => readListShare(l.share));
  const open = (id: string) => s.tasks().filter((t) => t.listId === id && !t.done).length;
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function copy(list: ListEntity) {
    const share = readListShare(list.share);
    if (!share) return;
    try {
      await navigator.clipboard.writeText(shareLink(location.origin, share));
      setCopied(list.id);
      setTimeout(() => setCopied((c) => (c === list.id ? null : c)), 2000);
    } catch {
      setError("Couldn't copy. Open the list and use its link button instead.");
    }
  }

  async function turnOff(list: ListEntity) {
    if (!confirm(`Turn off the link to "${list.name}"? It stops working for good; you can make a new one later.`)) return;
    setError(null);
    try {
      await stopSharing(list.id);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <main className="tasks-pane trash-pane">
      <header className="pane-header">
        <button className="icon-btn menu-btn" onClick={onMenu} aria-label="Menu">
          <Icon name="menu" />
        </button>
        <h1>Shared</h1>
      </header>
      <p className="trash-note muted small">
        Lists anyone with their link can see, read-only. Each link opens only its own list. Turning one off stops it for good.
      </p>
      <ErrorText error={error} />
      <div className="task-scroll">
        {shared.length === 0 && <p className="empty">No lists are shared. Use the link button at the top of a list to share it.</p>}
        <ul className="task-list">
          {shared.map((list) => {
            const n = open(list.id);
            return (
              <li key={list.id} className="task-row trash-row shared-list-row" onClick={() => onView(`list:${list.id}`)}>
                <div className="task-main">
                  <span className="task-title">
                    <ListIcon list={list} size={16} />
                    {list.name}
                  </span>
                  <span className="task-meta">
                    {n} open {n === 1 ? 'task' : 'tasks'} shared
                  </span>
                </div>
                <button
                  className="btn small"
                  onClick={(e) => {
                    e.stopPropagation();
                    void copy(list);
                  }}
                  aria-label={`Copy the link to "${list.name}"`}
                >
                  {copied === list.id ? 'Copied' : 'Copy link'}
                </button>
                <button
                  className="btn small danger"
                  onClick={(e) => {
                    e.stopPropagation();
                    void turnOff(list);
                  }}
                  aria-label={`Turn off the link to "${list.name}"`}
                >
                  Turn off
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
