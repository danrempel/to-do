import { Icon, Modal } from './ui';
import { ListIcon } from './ListIcon';
import { useStore } from '../lib/store';
import { sidebarRows } from '../lib/sections';

/** Pick the list to move the selected tasks to, laid out like the sidebar (sections unfolded). */
export function MoveSheet({
  count,
  currentListId,
  onPick,
  onClose,
}: {
  count: number;
  /** The list every selected task is already in, if they share one. */
  currentListId: string | null;
  onPick: (listId: string) => void;
  onClose: () => void;
}) {
  const s = useStore();
  const rows = sidebarRows(s.lists(), s.sections(), new Set());
  return (
    <Modal title={`Move ${count} task${count === 1 ? '' : 's'} to`} onClose={onClose} sheet>
      <div className="move-choices">
        {rows.map((r) =>
          r.kind === 'section' ? (
            r.lists.length > 0 && (
              <h3 key={r.id} className="move-section">
                {r.section.name}
              </h3>
            )
          ) : (
            <button
              key={r.id}
              className={`reschedule-choice move-choice ${r.list.id === currentListId ? 'current' : ''}`}
              disabled={r.list.id === currentListId}
              onClick={() => onPick(r.list.id)}
            >
              <ListIcon list={r.list} size={18} />
              <span>{r.list.name}</span>
              {r.list.id === currentListId && <Icon name="check" size={16} />}
            </button>
          ),
        )}
      </div>
    </Modal>
  );
}
