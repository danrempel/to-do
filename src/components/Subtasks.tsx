import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { DndContext, closestCenter } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Icon } from './ui';
import { restrictToVerticalAxis, useDragSensors } from './dnd';
import { useStore } from '../lib/store';
import { uuid } from '../lib/crypto';
import { addSubtask, moveSubtask, progress, readChecklist, removeSubtask, updateSubtask } from '../lib/checklist';
import type { Subtask, TaskEntity } from '../lib/types';

/** The subtask checklist in the task panel. */
export function Subtasks({ task }: { task: TaskEntity }) {
  const s = useStore();
  const items = readChecklist(task.checklist);
  const { done, total } = progress(items);
  const sensors = useDragSensors();
  const addBox = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [focusId, setFocusId] = useState<string | null>(null);

  // apply each change to the latest saved version, so quick edits never undo each other
  const change = (fn: (list: Subtask[]) => Subtask[]) => {
    const current = s.get(task.id) as TaskEntity | undefined;
    if (!current) return;
    const next = fn(readChecklist(current.checklist));
    const { checklist: _old, ...rest } = current;
    void s.save<TaskEntity>(next.length ? { ...rest, checklist: next } : rest);
  };

  const addLines = (text: string) => {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length) change((list) => lines.reduce((l, line) => addSubtask(l, uuid(), line), list));
  };

  return (
    <div className="field subtasks">
      <span>
        Subtasks
        {total > 0 && (
          <span className="subtask-progress">
            {done}/{total}
          </span>
        )}
      </span>
      {total > 0 && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis]}
          onDragEnd={({ active, over }) => over && change((l) => moveSubtask(l, String(active.id), String(over.id)))}
        >
          <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <ul className="subtask-list">
              {items.map((item, i) => (
                <SubtaskItem
                  key={item.id}
                  item={item}
                  autoFocus={focusId === item.id}
                  onToggle={() => change((l) => updateSubtask(l, item.id, { done: !item.done }))}
                  onText={(text) => change((l) => (text.trim() ? updateSubtask(l, item.id, { text: text.trim() }) : removeSubtask(l, item.id)))}
                  onRemove={() => {
                    change((l) => removeSubtask(l, item.id));
                    setFocusId(items[i - 1]?.id ?? null);
                  }}
                  onEnter={() => (items[i + 1] ? setFocusId(items[i + 1].id) : addBox.current?.focus())}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      <form
        className="subtask-add"
        onSubmit={(e) => {
          e.preventDefault();
          addLines(draft);
          setDraft('');
        }}
      >
        <Icon name="plus" size={16} />
        <input
          ref={addBox}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => {
            // pasting a list adds one subtask per line
            const text = e.clipboardData.getData('text');
            if (text.includes('\n')) {
              e.preventDefault();
              addLines(draft + text);
              setDraft('');
            }
          }}
          placeholder="Add a subtask"
          aria-label="Add a subtask"
          enterKeyHint="enter"
        />
      </form>
    </div>
  );
}

function SubtaskItem({
  item,
  autoFocus,
  onToggle,
  onText,
  onRemove,
  onEnter,
}: {
  item: Subtask;
  autoFocus: boolean;
  onToggle: () => void;
  onText: (text: string) => void;
  onRemove: () => void;
  onEnter: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const [text, setText] = useState(item.text);
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  const shown = editing ? text : item.text; // show changes from other devices unless you're typing
  const commit = () => {
    setEditing(false);
    if (cancelled.current) {
      cancelled.current = false; // Escape: keep the saved text
      return;
    }
    if (text !== item.text) onText(text);
  };
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition };

  return (
    <li ref={setNodeRef} style={style} className={`subtask ${item.done ? 'done' : ''} ${isDragging ? 'dragging' : ''}`}>
      <span ref={setActivatorNodeRef} className="grip" aria-label="Drag to reorder" {...attributes} {...listeners}>
        <Icon name="grip" size={16} />
      </span>
      <button
        type="button"
        className={`checkbox small ${item.done ? 'checked' : ''}`}
        aria-label={item.done ? `Mark "${item.text}" as not done` : `Mark "${item.text}" as done`}
        onClick={onToggle}
      >
        {item.done && <Icon name="check" size={12} />}
      </button>
      <input
        value={shown}
        autoFocus={autoFocus}
        aria-label="Subtask"
        onFocus={() => {
          setText(item.text);
          setEditing(true);
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
            onEnter();
          } else if (e.key === 'Backspace' && text === '') {
            e.preventDefault();
            onRemove();
          } else if (e.key === 'Escape') {
            cancelled.current = true;
            e.currentTarget.blur();
          }
        }}
      />
      <button type="button" className="icon-btn small subtask-remove" onClick={onRemove} aria-label={`Remove "${item.text}"`}>
        <Icon name="close" size={14} />
      </button>
    </li>
  );
}
