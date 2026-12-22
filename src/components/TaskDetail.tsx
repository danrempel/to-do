import { useCallback, useEffect, useRef, useState } from 'react';
import { FULL_SCREEN_DETAIL, Icon, useCoverBar, useMedia } from './ui';
import { barColors } from '../lib/theme';
import { RepeatField } from './RepeatField';
import { isNote } from '../lib/notes';
import { Subtasks } from './Subtasks';
import { PhotoViewer } from './PhotoViewer';
import { FlagButton } from './TaskList';
import { deleteTask, toggleDone } from '../lib/undo';
import { useStore, store } from '../lib/store';
import { inMyDay } from '../lib/myDay';
import { localDate } from '../lib/dates';
import { listGroups } from '../lib/sections';
import {
  attachFile,
  fileExtension,
  formatBytes,
  isImage,
  MAX_FILE_BYTES,
  openAttachment,
} from '../lib/attachments';
import type { AttachmentEntity, ListEntity, TaskEntity } from '../lib/types';

/** Keeps a text field in local state and saves it shortly after typing stops (and on unmount). */
function useDraft(taskId: string, field: 'title' | 'notes', initial: string) {
  const [value, setValue] = useState(initial);
  const latest = useRef(value);
  latest.current = value;

  const flush = () => {
    const t = store.get(taskId) as TaskEntity | undefined;
    if (t && t[field] !== latest.current) void store.save({ ...t, [field]: latest.current });
  };

  useEffect(() => {
    const id = setTimeout(flush, 600);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => flush, []);

  return [value, setValue, flush] as const;
}

export function TaskDetail({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const s = useStore();
  const task = s.live(taskId) as TaskEntity | undefined; // a task in the Trash doesn't open
  if (!task || task.type !== 'task') return null;
  return <TaskEditor key={taskId} task={task} onClose={onClose} />;
}

function TaskEditor({ task, onClose }: { task: TaskEntity; onClose: () => void }) {
  const s = useStore();
  useCoverBar(useMedia(FULL_SCREEN_DETAIL), barColors.page); // on smaller screens the task fills the screen
  const [title, setTitle, flushTitle] = useDraft(task.id, 'title', task.title);
  const [notes, setNotes, flushNotes] = useDraft(task.id, 'notes', task.notes);
  const [viewing, setViewing] = useState<string | null>(null); // id of the photo open in the viewer
  const closeViewer = useCallback(() => setViewing(null), []);
  const [uploading, setUploading] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const attachments = s.attachmentsFor(task.id);
  const inMyDayNow = inMyDay(task, localDate());
  // a note: no completing, no repeat and no My Day, but a date and time can remind (notes.ts)
  const note = isNote(task, s.get(task.listId) as ListEntity | undefined);
  const photos = attachments.filter(isImage);
  const update = (patch: Partial<TaskEntity>) => {
    const current = s.get(task.id) as TaskEntity;
    void s.save({ ...current, ...patch });
  };
  // a repeat moves from the due date, so clearing the date stops the repeat too
  const clearDue = () => update({ due: null, dueTime: null, repeat: undefined });

  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  async function addFiles(files: FileList | File[] | null) {
    if (!files) return;
    const list = [...files];
    setFileError(null);
    setUploading((n) => n + list.length);
    const problems: string[] = [];
    for (const f of list) {
      try {
        await attachFile(task.id, f);
      } catch (e) {
        problems.push(e instanceof Error ? e.message : `Could not add "${f.name}".`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (problems.length) setFileError(problems.join(' '));
  }

  async function open(a: AttachmentEntity) {
    if (isImage(a)) return setViewing(a.id);
    try {
      await openAttachment(a);
    } catch (e) {
      setFileError(e instanceof Error ? e.message : String(e));
    }
  }

  // no "are you sure?": it goes to the Trash, and the message that follows offers Undo
  async function remove() {
    onClose();
    await deleteTask(task.id);
  }

  return (
    <aside className="detail-pane">
      <header className="pane-header">
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <Icon name="back" />
        </button>
        {note ? (
          <span className="note-badge">
            <Icon name="notes" size={16} />
            Note
          </span>
        ) : (
          <button className={`btn small ${task.done ? '' : 'primary'}`} onClick={() => void toggleDone(task.id)}>
            {task.done ? 'Mark not done' : 'Mark done'}
          </button>
        )}
        <span className="spacer" />
        <FlagButton task={task} />
        <button className="icon-btn danger" onClick={remove} aria-label="Delete task">
          <Icon name="trash" />
        </button>
      </header>

      <div
        className={`detail-body ${dragging ? 'dragging' : ''}`}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void addFiles(e.dataTransfer.files);
        }}
      >
        <textarea
          className="title-input"
          value={title}
          rows={1}
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
          onBlur={flushTitle}
          placeholder="Task title"
        />

        {!task.done && !note && (
          <button
            className={`myday-toggle ${inMyDayNow ? 'on' : ''}`}
            aria-pressed={inMyDayNow}
            onClick={() => {
              const latest = s.get(task.id) as TaskEntity;
              void s.setMyDay(latest, !inMyDay(latest, localDate()));
            }}
          >
            <Icon name="sunrise" />
            <span>{inMyDayNow ? 'Added to My Day' : 'Add to My Day'}</span>
            {inMyDayNow && <span className="muted small">Remove</span>}
          </button>
        )}

        <div className="detail-grid">
          <label className="field">
            <span>List</span>
            <select
              value={task.listId}
              onChange={(e) => {
                const target = s.get(e.target.value) as ListEntity | undefined;
                // moving into a manually sorted list: put it at the top, where it's easy to find
                update({
                  listId: e.target.value,
                  ...(target?.sort === 'manual' ? { order: s.topOrderIn(target.id) } : {}),
                });
              }}
            >
              {listGroups(s.lists(), s.sections()).map((g) => {
                const options = g.lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ));
                return g.section ? (
                  <optgroup key={g.section.id} label={g.section.name}>
                    {options}
                  </optgroup>
                ) : (
                  options
                );
              })}
            </select>
          </label>
          <label className="field">
            <span>{note ? 'Date (for a reminder)' : 'Due date'}</span>
            {/* our own × to clear: Android's date picker doesn't always offer Clear */}
            <span className="input-clear">
              <input
                type="date"
                value={task.due ?? ''}
                onChange={(e) => (e.target.value ? update({ due: e.target.value }) : clearDue())}
              />
              {task.due && (
                <button type="button" className="icon-btn" onClick={clearDue} aria-label="Clear date" title="Clear date">
                  <Icon name="close" size={16} />
                </button>
              )}
            </span>
          </label>
          <label className="field">
            <span>Time (for a reminder)</span>
            <span className="input-clear">
              <input
                type="time"
                value={task.dueTime ?? ''}
                disabled={!task.due}
                onChange={(e) => update({ dueTime: e.target.value || null })}
              />
              {task.dueTime && (
                <button type="button" className="icon-btn" onClick={() => update({ dueTime: null })} aria-label="Clear time" title="Clear time">
                  <Icon name="close" size={16} />
                </button>
              )}
            </span>
          </label>
        </div>
        {!task.done && !note && <RepeatField task={task} onChange={update} />}
        <Subtasks task={task} />

        <label className="field">
          <span>Notes</span>
          <textarea
            className="notes-input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={flushNotes}
            placeholder="Add notes…"
            rows={6}
          />
        </label>

        <div className="field">
          <span>Attachments</span>
          <div className="attachments">
            {attachments.map((a) => (
              <div key={a.id} className="thumb" title={`${a.name} · ${formatBytes(a.size)}`}>
                <button className="thumb-img" onClick={() => void open(a)} aria-label={`Open ${a.name}`}>
                  {isImage(a) ? (
                    <img src={a.thumb} alt={a.name} />
                  ) : (
                    <span className="file-tile">
                      <span className={`file-ext ${a.mime === 'application/pdf' ? 'pdf' : ''}`}>{fileExtension(a.name)}</span>
                      <span className="file-name">{a.name}</span>
                      <span className="file-size">{formatBytes(a.size)}</span>
                    </span>
                  )}
                </button>
                <button
                  className="thumb-remove"
                  aria-label={`Remove ${a.name}`}
                  onClick={() => confirm(`Remove "${a.name}"?`) && void s.removeAttachment(a.id)}
                >
                  <Icon name="close" size={12} />
                </button>
              </div>
            ))}
            {Array.from({ length: uploading }, (_, i) => (
              <div key={`u${i}`} className="thumb loading" />
            ))}
            <button className="thumb add" onClick={() => fileInput.current?.click()} aria-label="Add files">
              <Icon name="plus" />
            </button>
          </div>
          <span className="muted small hint">
            Photos, PDFs or any other file, up to {formatBytes(MAX_FILE_BYTES)} each. You can also drop files here.
          </span>
          {fileError && <p className="error">{fileError}</p>}
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        <p className="muted small">
          Created {new Date(task.createdAt).toLocaleString()}
          {task.doneAt ? ` · Completed ${new Date(task.doneAt).toLocaleString()}` : ''}
        </p>
      </div>

      {viewing && <PhotoViewer photos={photos} startId={viewing} onClose={closeViewer} />}
    </aside>
  );
}
