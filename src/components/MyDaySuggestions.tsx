import { Icon, Modal } from './ui';
import { ListIcon } from './ListIcon';
import { useStore } from '../lib/store';
import { formatDue, localDate } from '../lib/dates';
import { myDaySuggestions } from '../lib/myDay';
import { withoutNotes } from '../lib/notes';

/** Tasks worth adding to My Day; tapping + adds one and it leaves the suggestions. */
export function MyDaySuggestions({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const today = localDate();
  const groups = myDaySuggestions(withoutNotes(s.tasks(), s.lists()), today);
  const lists = s.lists();
  return (
    <Modal title="Suggestions" onClose={onClose} sheet>
      {groups.length === 0 && <p className="muted">Nothing to suggest right now: no overdue, due or flagged tasks left.</p>}
      {groups.map((g) => (
        <section key={g.title} className="suggest-group">
          <h3 className="move-section">{g.title}</h3>
          {g.tasks.map((t) => {
            const list = lists.find((l) => l.id === t.listId);
            return (
              <div key={t.id} className="suggest-row">
                <div className="suggest-main">
                  <span className="suggest-title">{t.title || 'Untitled'}</span>
                  <span className="muted small">
                    {list && (
                      <>
                        <ListIcon list={list} size={12} /> {list.name}
                      </>
                    )}
                    {t.due && ` · ${formatDue(t)}`}
                  </span>
                </div>
                <button className="icon-btn" aria-label={`Add ${t.title || 'Untitled'} to My Day`} onClick={() => void s.setMyDay(t, true, today)}>
                  <Icon name="plus" />
                </button>
              </div>
            );
          })}
        </section>
      ))}
    </Modal>
  );
}
