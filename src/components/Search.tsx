import { useMemo, useState, type KeyboardEvent } from 'react';
import { Icon, FULL_SCREEN_DIALOGS, useMedia } from './ui';
import { TaskRow } from './TaskList';
import { ListIcon } from './ListIcon';
import { useStore } from '../lib/store';
import { byDue } from '../lib/dates';
import { searchTasks, type SearchHit } from '../lib/search';
import type { AttachmentEntity } from '../lib/types';

/** Escape clears the search, then a second press leaves the box. */
export function onSearchKey(e: KeyboardEvent<HTMLInputElement>, query: string, onQuery: (q: string) => void) {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  if (query) onQuery('');
  else e.currentTarget.blur();
}

/** Results for a search across all lists, grouped by list, with completed tasks folded away. */
export function SearchView({
  query,
  onQuery,
  selectedId,
  onSelect,
  onBack,
}: {
  query: string;
  onQuery: (q: string) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onBack: () => void;
}) {
  const s = useStore();
  const phone = useMedia(FULL_SCREEN_DIALOGS);
  const [showDone, setShowDone] = useState(false);
  const lists = s.lists();
  const version = s.getVersion(); // changes whenever any data changes

  const hits = useMemo(() => {
    const files = new Map<string, string[]>();
    for (const e of s.all()) {
      if (e.type === 'attachment' && (e as AttachmentEntity).purpose !== 'background') {
        files.set(e.taskId, [...(files.get(e.taskId) ?? []), e.name]);
      }
    }
    return searchTasks([...s.tasks()].sort(byDue), query, (id) => files.get(id) ?? []);
  }, [s, query, version]);

  const open = hits.filter((h) => !h.task.done);
  const done = hits.filter((h) => h.task.done).sort((a, b) => (b.task.doneAt ?? 0) - (a.task.doneAt ?? 0));
  const groups = lists
    .map((list) => ({ list, hits: open.filter((h) => h.task.listId === list.id) }))
    .filter((g) => g.hits.length);
  const row = (h: SearchHit, showList: boolean) => (
    <TaskRow
      key={h.task.id}
      task={h.task}
      selected={h.task.id === selectedId}
      onSelect={onSelect}
      list={showList ? lists.find((l) => l.id === h.task.listId) : undefined}
      match={h}
    />
  );
  const words = query.trim();

  return (
    <main className="tasks-pane search-pane">
      <header className="pane-header">
        <h1 className="search-title">
          Search
          {words && (
            <span className="muted search-count">
              {hits.length} {hits.length === 1 ? 'task' : 'tasks'}
            </span>
          )}
        </h1>
        {/* on phones the box lives here (on larger screens it is in the sidebar) */}
        <div className="search-bar">
          <button className="icon-btn" onClick={onBack} aria-label="Back">
            <Icon name="back" />
          </button>
          <input
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => onSearchKey(e, query, onQuery)}
            placeholder="Search all lists"
            aria-label="Search all lists"
            autoFocus={phone}
            enterKeyHint="search"
          />
          {query && (
            <button className="icon-btn" onClick={() => onQuery('')} aria-label="Clear search">
              <Icon name="close" />
            </button>
          )}
        </div>
      </header>

      <div className="task-scroll">
        {!words && <p className="empty">Search task titles, notes and attachment names in all your lists.</p>}
        {words && hits.length === 0 && <p className="empty">No tasks match “{words}”.</p>}
        {groups.map(({ list, hits }) => (
          <section key={list.id}>
            <h3 className="group-title with-icon">
              <ListIcon list={list} size={16} />
              {list.name}
            </h3>
            <ul className="task-list">{hits.map((h) => row(h, false))}</ul>
          </section>
        ))}
        {done.length > 0 && (
          <section>
            <button className="group-title toggle" onClick={() => setShowDone(!showDone)} aria-expanded={showDone}>
              <span className="toggle-mark" aria-hidden="true">{showDone ? '▾' : '▸'}</span> Completed ({done.length})
            </button>
            {showDone && <ul className="task-list">{done.map((h) => row(h, true))}</ul>}
          </section>
        )}
      </div>
    </main>
  );
}
