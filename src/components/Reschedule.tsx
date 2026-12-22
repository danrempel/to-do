import { useSyncExternalStore } from 'react';
import { Icon, Modal } from './ui';
import { useStore } from '../lib/store';
import { formatDue, localDate } from '../lib/dates';
import { rescheduleChoices } from '../lib/reschedule';
import { rescheduleTasks } from '../lib/undo';
import type { TaskEntity } from '../lib/types';

// Which tasks the sheet is open for. Kept outside the rows, so the sheet isn't rendered inside a
// moving (transformed) row and its clicks don't reach the row's own click handler.
let request: { ids: string[]; onPicked?: () => void } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Open the Reschedule sheet for one task or several; `onPicked` runs once a date is chosen. */
export function openReschedule(ids: string | string[], onPicked?: () => void) {
  request = { ids: typeof ids === 'string' ? [ids] : ids, onPicked };
  emit();
}
function closeReschedule() {
  request = null;
  emit();
}

/** Mounted once in App: the "Reschedule" sheet (a left swipe on a task, or several selected tasks). */
export function RescheduleHost() {
  const req = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => request,
  );
  const s = useStore();
  const tasks = (req?.ids ?? []).map((id) => s.live(id) as TaskEntity | undefined).filter((t): t is TaskEntity => t?.type === 'task');
  if (!req || !tasks.length) return null;
  return <RescheduleSheet tasks={tasks} onPicked={req.onPicked} onClose={closeReschedule} />;
}

function RescheduleSheet({ tasks, onPicked, onClose }: { tasks: TaskEntity[]; onPicked?: () => void; onClose: () => void }) {
  const one = tasks.length === 1 ? tasks[0] : null;
  const pick = (due: string | null) => {
    onClose();
    onPicked?.();
    void rescheduleTasks(
      tasks.map((t) => t.id),
      due,
    );
  };
  const choices = rescheduleChoices(localDate());
  const short = (date: string) => {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  };
  // the date they all share, if they do: marked in the list and shown in the date field
  const shared = tasks.every((t) => t.due === tasks[0].due) ? tasks[0].due : null;
  // a repeating task needs its date, so "Remove date" is only offered when none repeats
  const canRemove = tasks.some((t) => t.due) && !tasks.some((t) => t.repeat);
  return (
    <Modal title="Reschedule" onClose={onClose} sheet>
      <p className="reschedule-task">
        {one ? one.title || 'Untitled' : `${tasks.length} tasks`}
        {one?.due && <span className="muted"> · {formatDue(one)}</span>}
      </p>
      <div className="reschedule-choices">
        {choices.map((c) => (
          <button key={c.id} className={`reschedule-choice ${shared === c.date ? 'current' : ''}`} onClick={() => pick(c.date)}>
            <span>{c.label}</span>
            <span className="muted">{short(c.date)}</span>
            {shared === c.date && <Icon name="check" size={16} />}
          </button>
        ))}
        <label className="reschedule-choice pick">
          <span>Pick a date</span>
          <input type="date" aria-label="Pick a date" value={shared ?? ''} onChange={(e) => e.target.value && pick(e.target.value)} />
        </label>
        {canRemove && (
          <button className="reschedule-choice remove" onClick={() => pick(null)}>
            <span>Remove date</span>
          </button>
        )}
      </div>
    </Modal>
  );
}
