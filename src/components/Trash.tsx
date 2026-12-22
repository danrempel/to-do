import { useStore, TRASH_DAYS } from '../lib/store';
import { Icon } from './ui';
import { ListIcon } from './ListIcon';
import type { ListEntity, TaskEntity } from '../lib/types';

const DAY = 86_400_000;

/** "Deleted today · 30 days left" */
function when(trashedAt: number, now = Date.now()) {
  const days = Math.floor((now - trashedAt) / DAY);
  const ago = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  const left = Math.max(1, TRASH_DAYS - days);
  return `Deleted ${ago} · ${left} ${left === 1 ? 'day' : 'days'} left`;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function TrashView({ onMenu }: { onMenu: () => void }) {
  const s = useStore();
  const { lists, tasks } = s.trash();
  const empty = lists.length === 0 && tasks.length === 0;
  const total = tasks.length + lists.reduce((n, l) => n + 1 + l.tasks.length, 0);
  const listName = (id: string) => (s.live(id) as ListEntity | undefined)?.name;

  async function purge(name: string, run: () => Promise<void>) {
    if (confirm(`Delete ${name} forever? This can't be undone.`)) await run();
  }

  return (
    <main className="tasks-pane trash-pane">
      <header className="pane-header">
        <button className="icon-btn menu-btn" onClick={onMenu} aria-label="Menu">
          <Icon name="menu" />
        </button>
        <h1>Trash</h1>
        {!empty && (
          <button className="btn small" onClick={() => void purge(`everything in the Trash (${count(total, 'item', 'items')})`, () => s.emptyTrash())}>
            Empty trash
          </button>
        )}
      </header>
      <p className="trash-note muted small">
        Deleted tasks and lists stay here for {TRASH_DAYS} days, then they're deleted for good, along with their
        attachments.
      </p>
      <div className="task-scroll">
        {empty && <p className="empty">The Trash is empty.</p>}
        {lists.length > 0 && (
          <section>
            <h3 className="group-title">Lists</h3>
            <ul className="task-list">
              {lists.map(({ list, tasks }) => (
                <TrashRow
                  key={list.id}
                  title={list.name}
                  list={list}
                  meta={`${count(tasks.length, 'task', 'tasks')} · ${when(list.trashedAt!)}`}
                  onRestore={() => s.restoreList(list.id)}
                  onPurge={() => purge(`the list "${list.name}" and its ${count(tasks.length, 'task', 'tasks')}`, () => s.purgeList(list.id))}
                />
              ))}
            </ul>
          </section>
        )}
        {tasks.length > 0 && (
          <section>
            {lists.length > 0 && <h3 className="group-title">Tasks</h3>}
            <ul className="task-list">
              {tasks.map((t: TaskEntity) => {
                const from = listName(t.listId);
                return (
                  <TrashRow
                    key={t.id}
                    title={t.title || 'Untitled'}
                    meta={`${from ? `From ${from}` : 'Its list was deleted: restores to the Inbox'} · ${when(t.trashedAt!)}`}
                    onRestore={() => s.restoreTask(t.id)}
                    onPurge={() => purge(`"${t.title || 'Untitled'}"`, () => s.purgeTask(t.id))}
                  />
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

function TrashRow({
  title,
  meta,
  list,
  onRestore,
  onPurge,
}: {
  title: string;
  meta: string;
  /** The deleted list, shown with its icon. */
  list?: ListEntity;
  onRestore: () => Promise<void>;
  onPurge: () => Promise<void>;
}) {
  return (
    <li className="task-row trash-row">
      <div className="task-main">
        <span className="task-title">
          {list && <ListIcon list={list} size={16} />}
          {title}
        </span>
        <span className="task-meta">{meta}</span>
      </div>
      <button className="btn small" onClick={() => void onRestore()} aria-label={`Restore "${title}"`}>
        Restore
      </button>
      <button className="icon-btn danger" onClick={() => void onPurge()} aria-label={`Delete "${title}" forever`} title="Delete forever">
        <Icon name="trash" />
      </button>
    </li>
  );
}
