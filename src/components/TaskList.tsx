import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type Ref } from 'react';
import { useDndMonitor, useDraggable, type DraggableSyntheticListeners } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ErrorText, errorMessage, Icon, Modal, useBackToClose } from './ui';
import { ColorPicker } from './ColorPicker';
import { useDragClickGuard } from './dnd';
import type { DropTo, TaskDrag } from './DragArea';
import { useStore } from '../lib/store';
import { addDays, byDue, byImportance, dropTarget, dueState, formatDue, formatTime, importantFirst, listOrder, listSort, localDate } from '../lib/dates';
import type { AttachmentEntity, ListBackground, ListEntity, TaskEntity } from '../lib/types';
import { attachBackground } from '../lib/attachments';
import { BACKGROUND_PRESETS, DEFAULT_FADE, readBackground, useTheme, type PresetId, listColorsFor, gaugeFor } from '../lib/theme';
import { ListBackdrop } from './ListBackdrop';
import { ListIcon } from './ListIcon';
import { LIST_ICONS, listIcon } from '../lib/listIcons';
import type { Piece, SearchHit } from '../lib/search';
import { describeRepeat, readRepeat } from '../lib/repeat';
import { progress, readChecklist } from '../lib/checklist';
import type { View } from './Sidebar';
import { deleteList, toggleDone } from '../lib/undo';
import { sectionOf } from '../lib/sections';
import { parseQuickAdd, type QuickKind } from '../lib/quickAdd';
import { useRowSwipe } from './useRowSwipe';
import { openReschedule } from './Reschedule';
import { MoveSheet } from './MoveSheet';
import { pickedInOrder, pickRange, togglePick } from '../lib/selection';
import { completeTasks, deleteTasks, flagTasks, moveTasks, setMyDayTasks } from '../lib/undo';
import { inMyDay } from '../lib/myDay';
import { MyDaySuggestions } from './MyDaySuggestions';
import { Celebration, nextCelebration } from './Celebration';
import { CELEBRATION_MS, DONE_DELAY, type Celebration as CelebrationKind } from '../lib/celebrate';
import { doneTodayIn, shouldCelebrate } from '../lib/allDone';
import { isNote, isNotesList, withoutNotes } from '../lib/notes';
import { DailyQuote, showQuote, useQuoteHidden } from './DailyQuote';
import { ShareList } from './ShareList';

interface Group {
  title?: string;
  tasks: TaskEntity[];
}

export function TaskList({
  view,
  selectedId,
  onSelect,
  onMenu,
  onSearch,
  onListDeleted,
  focusAdd = false,
}: {
  view: View;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMenu: () => void;
  onSearch: () => void;
  onListDeleted: () => void;
  /** Put the cursor in the quick add box (the New task icon shortcut). */
  focusAdd?: boolean;
}) {
  const s = useStore();
  const theme = useTheme();
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const today = localDate();
  const quoteHidden = useQuoteHidden(today);
  // notes lists show their notes; the to-do views leave them out (notes.ts)
  const all = view.startsWith('list:') || view === 'completed' ? s.tasks() : withoutNotes(s.tasks(), s.lists());
  const open = all.filter((t) => !t.done);
  const listId = view.startsWith('list:') ? view.slice(5) : null;
  const list = listId ? (s.live(listId) as ListEntity | undefined) : undefined;
  const lists = s.lists();
  const manual = list?.sort === 'manual';
  // flagged tasks go to the top of their list (and of each list in All tasks)
  const sortFor = (l: ListEntity) => importantFirst(listOrder(l));

  // drag to reorder tasks (manual lists only), and onto the sidebar (App's DragArea)
  const clicks = useDragClickGuard();
  const [pending, setPending] = useState<string[] | null>(null);

  // picking several tasks (ids only, in memory); null when not picking
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [moving, setMoving] = useState(false);
  const anchor = useRef<string | null>(null);
  const picking = picked !== null;
  const stopPicking = useCallback(() => {
    setPicked(null);
    setMoving(false);
    anchor.current = null;
  }, []);
  useBackToClose(picking, stopPicking);
  useEffect(stopPicking, [view, stopPicking]);

  let title = '';
  let groups: Group[] = [];
  let done: TaskEntity[] = [];
  let showList = true;

  if (view === 'myday') {
    title = 'My Day';
    groups = [{ tasks: open.filter((t) => inMyDay(t, today)).sort(importantFirst(byDue)) }];
    done = all.filter((t) => t.done && inMyDay(t, today)).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  } else if (view === 'today') {
    title = 'Today';
    const due = open.filter((t) => ['overdue', 'today'].includes(dueState(t) ?? '')).sort(byDue);
    groups = [
      { title: 'Overdue', tasks: due.filter((t) => dueState(t) === 'overdue') },
      { title: 'Today', tasks: due.filter((t) => dueState(t) === 'today') },
    ];
  } else if (view === 'upcoming') {
    title = 'Upcoming';
    const byDate = new Map<string, TaskEntity[]>();
    for (const t of open.filter((t) => t.due && t.due > today).sort(byDue)) {
      byDate.set(t.due!, [...(byDate.get(t.due!) ?? []), t]);
    }
    groups = [...byDate].map(([d, tasks]) => ({ title: formatDue({ due: d, dueTime: null }), tasks }));
  } else if (view === 'important') {
    title = 'Important';
    groups = [{ tasks: open.filter((t) => t.important).sort(byDue) }];
  } else if (view === 'all') {
    title = 'All tasks';
    showList = false;
    groups = lists.map((l) => ({ title: l.name, tasks: open.filter((t) => t.listId === l.id).sort(sortFor(l)) }));
  } else if (view === 'completed') {
    title = 'Completed';
    groups = [{ tasks: all.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)) }];
  } else if (list) {
    title = list.name;
    showList = false;
    let tasks = open.filter((t) => t.listId === list.id).sort(sortFor(list));
    if (manual && pending) {
      // show the dropped order immediately, while it is encrypted and saved
      const byId = new Map(tasks.map((t) => [t.id, t]));
      const ordered = pending.map((id) => byId.get(id)).filter((t): t is TaskEntity => !!t);
      tasks = [...ordered, ...tasks.filter((t) => !pending.includes(t.id))].sort(byImportance);
    }
    groups = [{ tasks }];
    done = all.filter((t) => t.done && t.listId === list.id).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  }
  groups = groups.filter((g) => g.tasks.length);

  const empty = groups.length === 0;

  // the "All done" moment: completing the last open task in My Day or Today
  const dayView = view === 'myday' || view === 'today' ? view : null;
  const openCount = groups.reduce((n, g) => n + g.tasks.length, 0);
  const doneToday = dayView ? doneTodayIn(dayView, all, Date.now()) : [];
  const lastOpen = useRef<{ view: string; open: number } | null>(null);
  const [celebrating, setCelebrating] = useState<{ view: string; kind: CelebrationKind } | null>(null);
  useEffect(() => {
    const now = { view, open: openCount };
    if (dayView && shouldCelebrate(lastOpen.current, now, doneToday, Date.now())) setCelebrating({ view, kind: nextCelebration() });
    lastOpen.current = now;
  });
  useEffect(() => {
    if (!celebrating) return;
    const timer = setTimeout(() => setCelebrating(null), CELEBRATION_MS[celebrating.kind]);
    return () => clearTimeout(timer);
  }, [celebrating]);
  const fresh = celebrating?.view === view ? celebrating.kind : null;
  // the celebrations play over copies of the tasks just completed, newest first
  const justDone = [...doneToday].sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 3).map((t) => t.title);
  const allDone = !!dayView && empty && doneToday.length > 0;
  const shownIds = [...groups.flatMap((g) => g.tasks), ...(showDone ? done : [])].map((t) => t.id);
  const pickedIds = picked ? pickedInOrder(picked, shownIds) : [];
  const pickedTasks = pickedIds.map((id) => s.get(id) as TaskEntity);
  const allFlagged = pickedTasks.length > 0 && pickedTasks.every((t) => t.important);
  const allMyDay = pickedTasks.length > 0 && pickedTasks.every((t) => inMyDay(t, today));
  const noteOf = (t: TaskEntity) => isNote(t, s.get(t.listId) as ListEntity | undefined);
  // notes can't be completed or go in My Day: those buttons only show when they'd do something
  const anyOpen = pickedTasks.some((t) => !t.done && !noteOf(t));
  const allNotes = pickedTasks.length > 0 && pickedTasks.every(noteOf);
  const sharedList = pickedTasks.length && pickedTasks.every((t) => t.listId === pickedTasks[0].listId) ? pickedTasks[0].listId : null;

  /** Row clicks while picking (and Ctrl/Shift-click to start picking on desktop). */
  const onPickClick = (id: string, e: ReactMouseEvent): boolean => {
    const range = e.shiftKey;
    if (!picking) {
      if (!range && !e.ctrlKey && !e.metaKey) return false;
      // Shift-click with a task open picks from the open one; otherwise just this one
      setPicked(range && selectedId ? pickRange(new Set(), shownIds, selectedId, id) : new Set([id]));
      anchor.current = id;
      return true;
    }
    const from = anchor.current; // read now: the updater below runs after the anchor moves
    setPicked((old) => (range ? pickRange(old ?? new Set(), shownIds, from, id) : togglePick(old ?? new Set(), id)));
    anchor.current = id;
    return true;
  };
  const startPicking = (id: string) => {
    setPicked(new Set([id]));
    anchor.current = id;
  };
  const selectAll = () => setPicked(pickedIds.length === shownIds.length ? new Set() : new Set(shownIds));
  const act = (fn: () => Promise<unknown> | void) => {
    stopPicking();
    void fn();
  };

  /** What a dragged row carries: every picked task when it is one of them. */
  const dragIds = (id: string) => (picked?.has(id) ? pickedIds : [id]);
  // the click that ends a drag neither opens the task nor picks it
  const selectRow = (id: string) => clicks.guard(() => onSelect(id))();
  const pickRow = (id: string, e: ReactMouseEvent) => clicks.dragging() || onPickClick(id, e);
  const isTaskDrag = (data: unknown) => (data as { type?: string } | undefined)?.type === 'task';
  useDndMonitor({
    onDragStart: ({ active }) => isTaskDrag(active.data.current) && clicks.onDragStart(),
    onDragCancel: ({ active }) => isTaskDrag(active.data.current) && clicks.onDragFinish(),
    onDragEnd: ({ active, over }) => {
      if (!isTaskDrag(active.data.current)) return;
      clicks.onDragFinish();
      if (!over) return;
      const { ids } = active.data.current as TaskDrag;
      const to = (over.data.current as { type?: string; to?: DropTo } | undefined)?.to;
      if (to) {
        if (picking) stopPicking();
        if (to.kind === 'list') void moveTasks(ids, to.listId);
        else if (to.kind === 'important') void flagTasks(ids, true);
        else void setMyDayTasks(ids.filter((id) => !(s.get(id) as TaskEntity | undefined)?.done), true);
        return;
      }
      // dropped among the rows of a manual list
      if (!manual || picking || !list || !groups[0]) return;
      const target = dropTarget(groups[0].tasks, String(active.id), String(over.id));
      if (active.id === target) return;
      const order = groups[0].tasks.map((t) => t.id);
      setPending(arrayMove(order, order.indexOf(String(active.id)), order.indexOf(target)));
      void s.moveTask(list.id, String(active.id), target).finally(() => setPending(null));
    },
  });

  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal')) return; // a sheet is open: it handles its own keys
      const typing = (e.target as HTMLElement).closest('input, textarea, select');
      if (e.key === 'Escape') stopPicking();
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !typing) {
        e.preventDefault();
        setPicked(new Set(shownIds));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const background = list ? readBackground(list.background) : null;
  const paneClass = [
    'tasks-pane',
    background && 'has-bg',
    background?.kind === 'image' && 'photo-bg',
    list && !background && listColorsFor(theme.scheme, theme.prefs) && 'tinted',
  ]
    .filter(Boolean)
    .join(' ');
  const listName = (id: string) => lists.find((l) => l.id === id);

  return (
    <main className={paneClass} style={list ? ({ '--list-color': list.color } as CSSProperties) : undefined}>
      {background && <ListBackdrop bg={background} />}
      {fresh && allDone && <Celebration kind={fresh} done={justDone} />}
      {!picking && <p className="welcome-msg">Welcome, Dan.</p>}
      {picking ? (
        <header className="pane-header pick-header">
          <button className="icon-btn" onClick={stopPicking} aria-label="Stop selecting">
            <Icon name="close" />
          </button>
          <h1 aria-live="polite">{pickedIds.length} selected</h1>
          <button className="pick-all" onClick={selectAll} disabled={!shownIds.length}>
            {pickedIds.length === shownIds.length && shownIds.length ? 'Select none' : 'Select all'}
          </button>
        </header>
      ) : (
      <header className="pane-header">
        <button className="icon-btn menu-btn" onClick={onMenu} aria-label="Menu">
          <Icon name="menu" />
        </button>
        <h1>
          {list && <ListIcon list={list} size={24} className="big" />}
          {title}
          {view === 'myday' && (
            <span className="h1-sub">{new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
          )}
        </h1>
        <button className="icon-btn search-btn" onClick={onSearch} aria-label="Search">
          <Icon name="search" />
        </button>
        {view === 'myday' && theme.prefs.quote && quoteHidden && (
          <button className="icon-btn" onClick={showQuote} aria-label="Show today's quote" title="Show today's quote">
            <Icon name="quote" />
          </button>
        )}
        {view === 'myday' && (
          <button className="icon-btn" onClick={() => setSuggesting(true)} aria-label="Suggestions" title="Suggestions">
            <Icon name="bulb" />
          </button>
        )}
        {!empty && (
          <button className="icon-btn" onClick={() => setPicked(new Set())} aria-label="Select tasks" title="Select tasks (or Ctrl+click a task)">
            <Icon name="checkSquare" />
          </button>
        )}
        {list && (
          <button
            className={`icon-btn share-btn ${list.share ? 'on' : ''}`}
            onClick={() => setSharing(true)}
            aria-label={list.share ? 'Shared by link' : 'Share list'}
            title={list.share ? 'Shared by link' : 'Share list'}
          >
            <Icon name="link" />
          </button>
        )}
        {list && (
          <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Edit list">
            <Icon name="edit" />
          </button>
        )}
      </header>
      )}

      {list && !picking && (
        <div className="sort-bar">
          <div className="segmented" role="radiogroup" aria-label="Sort tasks by">
            {(
              [
                ['due', 'Due date'],
                ['manual', 'Manual'],
                ['az', 'A–Z'],
                ['za', 'Z–A'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                role="radio"
                aria-checked={listSort(list) === value}
                className={listSort(list) === value ? 'on' : ''}
                onClick={() => void s.setListSort(list, value)}
              >
                {label}
              </button>
            ))}
          </div>
          {manual && <span className="muted small">Drag tasks to reorder{matchMedia('(pointer: coarse)').matches ? ' (press and hold)' : ''}</span>}
        </div>
      )}

      {view !== 'completed' && !picking && <QuickAdd view={view} onAdded={onSelect} focus={focusAdd} />}
      {gaugeFor(theme.scheme) && dayView && !picking && openCount + doneToday.length > 0 && (
        <DayGauge done={doneToday.length} total={openCount + doneToday.length} />
      )}

      <div className="task-scroll">
        {view === 'myday' && !picking && theme.prefs.quote && <DailyQuote today={today} />}
        {allDone && (
          <div
            className={fresh ? `all-done fresh${fresh === 'confetti' ? '' : ' after-fx'}` : 'all-done'}
            style={fresh && fresh !== 'confetti' ? ({ '--done-delay': `${DONE_DELAY[fresh]}s` } as CSSProperties) : undefined}
            role="status"
          >
            <span className="all-done-mark">
              <Icon name="check" size={32} />
            </span>
            <h2>All done for today</h2>
            <p>
              {doneToday.length === 1 ? '1 task' : `${doneToday.length} tasks`} completed. Enjoy the rest of your day.
            </p>
          </div>
        )}
        {empty && !allDone && (
          <p className="empty">
            {view === 'myday'
              ? 'Plan your day: add tasks here, or tap Suggestions (the light bulb) for overdue, due and flagged ones. My Day starts empty each morning.'
              : view === 'today'
              ? 'Nothing due today.'
              : view === 'completed'
                ? 'No completed tasks yet.'
                : view === 'important'
                  ? 'Nothing flagged. Flag a task to see it here.'
                  : isNotesList(list)
                    ? 'No notes here yet. Notes are for things to refer back to: they can have a reminder, but no checkbox.'
                    : 'No tasks here yet.'}
          </p>
        )}
        {manual && !picking && list && groups[0] && (
          <SortableContext items={groups[0].tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
            <ul className="task-list">
              {groups[0].tasks.map((t) => (
                <SortableTaskRow
                  key={t.id}
                  task={t}
                  selected={t.id === selectedId}
                  onSelect={selectRow}
                  onPickClick={pickRow}
                  onStartPicking={startPicking}
                />
              ))}
            </ul>
          </SortableContext>
        )}
        {(!manual || picking) && groups.map((g, i) => (
          <section key={g.title ?? i}>
            {g.title && <h3 className={`group-title ${g.title === 'Overdue' ? 'overdue' : ''}`}>{g.title}</h3>}
            <ul className="task-list">
              {g.tasks.map((t) => (
                <DraggableTaskRow
                  key={t.id}
                  ids={dragIds(t.id)}
                  task={t}
                  selected={t.id === selectedId}
                  onSelect={selectRow}
                  list={showList ? listName(t.listId) : undefined}
                  hideMyDay={view === 'myday'}
                  picking={picked ? picked.has(t.id) : undefined}
                  onPickClick={pickRow}
                  onStartPicking={startPicking}
                />
              ))}
            </ul>
          </section>
        ))}
        {done.length > 0 && (
          <section>
            <button className="group-title toggle" onClick={() => setShowDone(!showDone)}>
              <span className="toggle-mark" aria-hidden="true">{showDone ? '▾' : '▸'}</span> Completed ({done.length})
            </button>
            {showDone && (
              <ul className="task-list">
                {done.map((t) => (
                  <DraggableTaskRow
                    key={t.id}
                    ids={dragIds(t.id)}
                    task={t}
                    selected={t.id === selectedId}
                    onSelect={selectRow}
                    picking={picked ? picked.has(t.id) : undefined}
                    onPickClick={pickRow}
                    onStartPicking={startPicking}
                  />
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {picking && (
        <div className="pick-bar" role="toolbar" aria-label="Selected tasks">
          <button disabled={!pickedIds.length} onClick={() => setMoving(true)}>
            <Icon name="moveTo" />
            <span>Move</span>
          </button>
          <button disabled={!pickedIds.length} onClick={() => openReschedule(pickedIds, stopPicking)}>
            <Icon name="calendar" />
            <span>Date</span>
          </button>
          {!allNotes && (
            <button disabled={!pickedIds.length} onClick={() => act(() => setMyDayTasks(pickedIds, !allMyDay))}>
              <Icon name="sunrise" />
              <span>{allMyDay ? 'Not today' : 'My Day'}</span>
            </button>
          )}
          <button disabled={!pickedIds.length} onClick={() => act(() => flagTasks(pickedIds, !allFlagged))}>
            <Icon name="flag" />
            <span>{allFlagged ? 'Unflag' : 'Flag'}</span>
          </button>
          {(anyOpen || !pickedIds.length) && (
            <button disabled={!pickedIds.length} onClick={() => act(() => completeTasks(pickedIds))}>
              <Icon name="check" />
              <span>Complete</span>
            </button>
          )}
          <button className="danger" disabled={!pickedIds.length} onClick={() => act(() => deleteTasks(pickedIds))}>
            <Icon name="trash" />
            <span>Delete</span>
          </button>
        </div>
      )}
      {moving && pickedIds.length > 0 && (
        <MoveSheet
          count={pickedIds.length}
          currentListId={sharedList}
          onClose={() => setMoving(false)}
          onPick={(target) => act(() => moveTasks(pickedIds, target))}
        />
      )}

      {suggesting && <MyDaySuggestions onClose={() => setSuggesting(false)} />}

      {sharing && list && <ShareList listId={list.id} onClose={() => setSharing(false)} />}

      {editing && list && (
        <EditList
          list={list}
          onClose={() => setEditing(false)}
          onDeleted={() => {
            setEditing(false);
            onListDeleted();
          }}
        />
      )}
    </main>
  );
}

/** A styled theme's gauge (gaugeFor): how much of My Day or Today is done. */
function DayGauge({ done, total }: { done: number; total: number }) {
  return (
    <div className="day-gauge" role="meter" aria-label="Done today" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={`${done} of ${total} done`}>
      <span className="day-gauge-label" aria-hidden="true">
        <span className="day-gauge-name">DONE</span>
        <b>
          <span>{done}</span>/{total}
        </b>
      </span>
      <span className="day-gauge-bar" aria-hidden="true">
        <span style={{ width: `${Math.round((done / total) * 100)}%` }} />
      </span>
    </div>
  );
}

function QuickAdd({ view, onAdded, focus }: { view: View; onAdded: (id: string) => void; focus: boolean }) {
  const s = useStore();
  const [title, setTitle] = useState('');
  // Kinds the user turned back into text with a chip's ×; forgotten once the box is empty.
  const [ignore, setIgnore] = useState<ReadonlySet<QuickKind>>(new Set());
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) input.current?.focus();
  }, [focus]);
  const lists = s.lists();
  // in a notes list, "every week" stays part of the text: notes don't repeat
  const notesView = view.startsWith('list:') && isNotesList(s.get(view.slice(5)) as ListEntity | undefined);
  const parsed = useMemo(() => {
    const now = new Date();
    return parseQuickAdd(title, {
      today: localDate(now),
      now: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      lists,
      ignore: notesView ? new Set<QuickKind>([...ignore, 'repeat']) : ignore,
    });
  }, [title, lists, ignore, notesView]);

  function change(text: string) {
    setTitle(text);
    if (!text.trim() && ignore.size) setIgnore(new Set());
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const inbox = s.inbox();
    const listId = parsed.listId ?? (view.startsWith('list:') ? view.slice(5) : inbox?.id);
    if (!listId) return;
    const today = localDate();
    const due = parsed.due ?? (view === 'today' ? today : view === 'upcoming' ? addDays(today, 1) : null);
    setTitle('');
    setIgnore(new Set());
    // a note keeps its date and time (for a reminder) but doesn't repeat or go in My Day
    const note = isNotesList(s.get(listId) as ListEntity | undefined);
    const t = await s.createTask({
      title: parsed.title,
      listId,
      due,
      dueTime: due ? parsed.dueTime : null,
      ...(parsed.important || view === 'important' ? { important: true } : {}),
      ...(view === 'myday' && !note ? { myDay: today } : {}),
      ...(parsed.repeat && !note ? { repeat: parsed.repeat } : {}),
    });
    if (window.matchMedia('(min-width: 1000px)').matches) onAdded(t.id);
  }

  const dateToken = parsed.tokens.some((t) => t.kind === 'date');
  const chipLabel = (kind: QuickKind): ReactNode => {
    switch (kind) {
      case 'date':
        return formatDue({ due: parsed.due, dueTime: null });
      case 'time':
        // with no date typed, say which day the time lands on
        return dateToken || !parsed.dueTime ? formatTime(parsed.dueTime ?? '') : formatDue({ due: parsed.due, dueTime: parsed.dueTime });
      case 'repeat':
        return parsed.repeat ? describeRepeat(parsed.repeat) : '';
      case 'list': {
        const l = lists.find((x) => x.id === parsed.listId);
        return l ? (
          <>
            <ListIcon list={l} size={13} /> {l.name}
          </>
        ) : null;
      }
      case 'important':
        return 'Important';
    }
  };
  const chipIcon: Partial<Record<QuickKind, string>> = { date: 'calendar', time: 'clock', repeat: 'repeat', important: 'flag' };

  return (
    <form className={`quick-add${parsed.tokens.length ? ' has-chips' : ''}`} onSubmit={submit}>
      <Icon name="plus" />
      <input
        ref={input}
        value={title}
        onChange={(e) => change(e.target.value)}
        placeholder={
          view === 'myday'
            ? 'Add a task to My Day'
            : view === 'today'
            ? 'Add a task due today'
            : view === 'upcoming'
              ? 'Add a task due tomorrow'
              : view === 'important'
                ? 'Add an important task'
                : view.startsWith('list:') && isNotesList(s.get(view.slice(5)) as ListEntity | undefined)
                  ? 'Add a note'
                  : 'Add a task'
        }
        aria-describedby="quick-add-chips"
        enterKeyHint="done"
      />
      <div className="quick-chips" id="quick-add-chips" aria-live="polite">
        {parsed.tokens.map((t) => (
          <span key={t.kind} className={`quick-chip ${t.kind}`} title={`From "${t.text.trim()}"`}>
            {chipIcon[t.kind] && <Icon name={chipIcon[t.kind]!} size={13} />}
            <span>{chipLabel(t.kind)}</span>
            <button
              type="button"
              aria-label={`Keep "${t.text.trim()}" as text`}
              onClick={() => {
                setIgnore((old) => new Set([...old, t.kind]));
                input.current?.focus(); // the chip goes away; carry on typing
              }}
            >
              <Icon name="close" size={11} />
            </button>
          </span>
        ))}
      </div>
    </form>
  );
}

function SortableTaskRow(props: {
  task: TaskEntity;
  selected: boolean;
  onSelect: (id: string) => void;
  onPickClick: (id: string, e: ReactMouseEvent) => boolean;
  onStartPicking: (id: string) => void;
}) {
  const data: TaskDrag = { type: 'task', ids: [props.task.id], sortable: true };
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: props.task.id, data });
  return (
    <TaskRow
      {...props}
      drag={{
        ref: setNodeRef,
        listeners,
        dragging: isDragging,
        sortable: true,
        style: { transform: CSS.Translate.toString(transform), transition },
      }}
    />
  );
}

/**
 * A row that a mouse can drag onto the sidebar (to another list, My Day or Important); it stays in
 * place while a copy follows the pointer (DragArea). Fingers keep their long press and swipes.
 */
function DraggableTaskRow({ ids, ...props }: Parameters<typeof TaskRow>[0] & { ids: string[] }) {
  const data: TaskDrag = { type: 'task', ids, sortable: false };
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: props.task.id, data });
  return (
    <TaskRow
      {...props}
      drag={{
        ref: setNodeRef,
        listeners: listeners && { onMouseDown: listeners.onMouseDown },
        dragging: isDragging,
        sortable: false,
        style: {},
      }}
    />
  );
}

interface DragProps {
  ref: Ref<HTMLLIElement>;
  listeners: DraggableSyntheticListeners;
  dragging: boolean;
  /** Reordered among its neighbours, by mouse or a finger's hold (not only dragged to the sidebar). */
  sortable: boolean;
  style: CSSProperties;
}

/** Text with the matched parts of a search marked. */
export function Marked({ pieces }: { pieces: Piece[] }) {
  return (
    <>
      {pieces.map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}
    </>
  );
}

export function TaskRow({
  task,
  selected,
  onSelect,
  list,
  drag,
  match,
  picking,
  onPickClick,
  onStartPicking,
  hideMyDay,
}: {
  task: TaskEntity;
  selected: boolean;
  onSelect: (id: string) => void;
  list?: ListEntity;
  drag?: DragProps;
  /** Picking several tasks: whether this one is picked (undefined when not picking). */
  picking?: boolean;
  /** A click while picking, or a Ctrl/Shift-click to start: returns true when it was handled. */
  onPickClick?: (id: string, e: ReactMouseEvent) => boolean;
  /** A long press with a finger: start picking with this task. */
  onStartPicking?: (id: string) => void;
  /** In the My Day view, where marking each row "My Day" would say nothing. */
  hideMyDay?: boolean;
  /** In search results: what matched, to highlight. */
  match?: Pick<SearchHit, 'title' | 'snippet' | 'files'>;
}) {
  const s = useStore();
  // a note: no checkbox, no completing, and its date is a reminder rather than a deadline
  const note = isNote(task, s.get(task.listId) as ListEntity | undefined);
  const state = note ? null : dueState(task);
  const attachments = s.attachmentsFor(task.id).length;
  const subtasks = progress(readChecklist(task.checklist));
  const swipe = useRowSwipe({
    sortable: !!drag?.sortable,
    disabled: picking !== undefined,
    canReschedule: !task.done && !note,
    canComplete: !note,
    onComplete: () => toggleDone(task.id),
    onReschedule: () => openReschedule(task.id),
    onLongPress: onStartPicking && (() => onStartPicking(task.id)),
  });

  return (
    <li
      ref={drag?.ref}
      style={swipe.style ? { ...drag?.style, ...swipe.style } : drag?.style}
      className={`task-row ${selected ? 'selected' : ''} ${task.done ? 'done' : ''} ${drag?.sortable ? 'sortable' : ''} ${drag?.dragging ? (drag.sortable ? 'dragging' : 'drag-source') : ''} ${swipe.swiping ? 'swiping' : ''} ${picking !== undefined ? 'picking' : ''} ${picking ? 'picked' : ''}`}
      onClick={swipe.guard((e: ReactMouseEvent) => {
        if (!onPickClick?.(task.id, e)) onSelect(task.id);
      })}
      {...swipe.handlers}
      {...drag?.listeners}
    >
      {swipe.dx !== 0 && (
        <span
          className={`swipe-action ${swipe.dx > 0 ? 'complete' : 'reschedule'} ${swipe.armed ? 'armed' : ''}`}
          style={swipe.dx > 0 ? { left: -swipe.dx, width: swipe.dx } : { right: swipe.dx, width: -swipe.dx }}
          aria-hidden="true"
        >
          <Icon name={swipe.dx > 0 ? 'check' : 'calendar'} size={18} />
          <span>{swipe.dx > 0 ? (task.done ? 'Not done' : 'Done') : 'Reschedule'}</span>
        </span>
      )}
      {picking !== undefined ? (
        <button
          className={`checkbox pick ${picking ? 'checked' : ''}`}
          role="checkbox"
          aria-checked={picking}
          aria-label={`Select ${task.title || 'Untitled'}`}
          onClick={(e) => {
            e.stopPropagation();
            onPickClick?.(task.id, e);
          }}
        >
          {picking && <Icon name="check" size={14} />}
        </button>
      ) : note ? (
        <span className="note-mark" title="Note" aria-hidden="true">
          <Icon name="notes" size={16} />
        </span>
      ) : (
        <button
          className={`checkbox ${task.done ? 'checked' : ''}`}
          aria-label={task.done ? 'Mark as not done' : 'Mark as done'}
          onClick={(e) => {
            e.stopPropagation();
            void toggleDone(task.id);
          }}
        >
          {task.done && <Icon name="check" size={14} />}
        </button>
      )}
      <div className="task-main">
        <span className="task-title">{match && task.title ? <Marked pieces={match.title} /> : task.title || 'Untitled'}</span>
        {match?.snippet && (
          <span className="task-snippet">
            <Marked pieces={match.snippet} />
          </span>
        )}
        <span className="task-meta">
          {task.due && <span className={`due ${state ?? ''}`}>{formatDue(task)}</span>}
          {!hideMyDay && !task.done && inMyDay(task, localDate()) && (
            <span className="myday-mark" title="In My Day">
              <Icon name="sunrise" size={14} />
              My Day
            </span>
          )}
          {task.repeat && !task.done && !note && (
            <span className="repeat-icon" title={readRepeat(task.repeat) ? describeRepeat(readRepeat(task.repeat)!) : undefined}>
              <Icon name="repeat" size={14} />
            </span>
          )}
          {list && (
            <span className="list-chip">
              <ListIcon list={list} size={13} />
              {list.name}
            </span>
          )}
          {subtasks.total > 0 && (
            <span className={`subtask-count ${subtasks.done === subtasks.total ? 'all' : ''}`} title="Subtasks done">
              <Icon name="checkSquare" size={14} />
              {subtasks.done}/{subtasks.total}
            </span>
          )}
          {task.notes && !match?.snippet && <Icon name="notes" size={14} />}
          {match?.files.map((name, i) => (
            <span key={i} className="att-count matched-file">
              <Icon name="clip" size={14} />
              <Marked pieces={name} />
            </span>
          ))}
          {attachments > 0 && !match?.files.length && (
            <span className="att-count">
              <Icon name="clip" size={14} />
              {attachments}
            </span>
          )}
        </span>
      </div>
      {picking === undefined && (!task.done || task.important) && <FlagButton task={task} />}
      {drag && (
        <span className="grip" aria-hidden="true">
          <Icon name="grip" size={18} />
        </span>
      )}
    </li>
  );
}

/** Flag or unflag a task as important. */
export function FlagButton({ task, className = '' }: { task: TaskEntity; className?: string }) {
  const s = useStore();
  const on = !!task.important;
  return (
    <button
      className={`icon-btn flag-btn ${on ? 'on' : ''} ${className}`}
      aria-label="Important"
      aria-pressed={on}
      title={on ? 'Important (click to unflag)' : 'Flag as important'}
      onClick={(e) => {
        e.stopPropagation();
        void s.setImportant((s.get(task.id) as TaskEntity | undefined) ?? task, !on);
      }}
    >
      <Icon name="flag" size={18} />
    </button>
  );
}

type BgChoice =
  | { kind: 'none' }
  | { kind: 'preset'; preset: PresetId }
  /** attachmentId: the saved photo; file: a newly picked one, stored on Save. */
  | { kind: 'image'; attachmentId?: string; file?: File };

function EditList({ list, onClose, onDeleted }: { list: ListEntity; onClose: () => void; onDeleted: () => void }) {
  const s = useStore();
  const [name, setName] = useState(list.name);
  const [color, setColor] = useState(list.color);
  const [icon, setIcon] = useState(listIcon(list).id);
  const sections = s.sections();
  const [section, setSection] = useState(sectionOf(list, sections) ?? '');
  const saved = readBackground(list.background);
  const [bg, setBg] = useState<BgChoice>(
    saved?.kind === 'image' ? { kind: 'image', attachmentId: saved.attachmentId } : (saved ?? { kind: 'none' }),
  );
  const [fade, setFade] = useState(saved?.kind === 'image' ? saved.fade : DEFAULT_FADE);
  const [notes, setNotes] = useState(isNotesList(list));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const count = s.tasks().filter((t) => t.listId === list.id).length;

  // preview of the photo: a newly picked file, or the saved photo's thumbnail
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const pickedFile = bg.kind === 'image' ? bg.file : undefined;
  useEffect(() => {
    if (!pickedFile) return setFileUrl(null);
    const url = URL.createObjectURL(pickedFile);
    setFileUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pickedFile]);
  const savedPhoto = bg.kind === 'image' && bg.attachmentId ? (s.get(bg.attachmentId) as AttachmentEntity | undefined) : undefined;
  const photoPreview = fileUrl ?? savedPhoto?.thumb ?? null;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let background: ListBackground | undefined;
      if (bg.kind === 'preset') background = { kind: 'preset', preset: bg.preset };
      if (bg.kind === 'image') {
        const id = bg.file ? (await attachBackground(list.id, bg.file)).id : bg.attachmentId;
        if (id) background = { kind: 'image', attachmentId: id, fade };
      }
      const next: ListEntity = { ...list, name: name.trim() || list.name, color };
      // the default icon isn't stored, so a list keeps following it
      if (icon === listIcon({ isInbox: list.isInbox }).id) delete next.icon;
      else next.icon = icon;
      if (background) next.background = background;
      else delete next.background;
      if (notes && !list.isInbox) next.notes = true;
      else delete next.notes;
      await s.save(next);
      if ((section || null) !== sectionOf(list, sections)) await s.moveListToSection(list.id, section || null);
      // remove photos the list no longer uses (replaced, removed, or left over from a sync conflict)
      const keep = background?.kind === 'image' ? background.attachmentId : null;
      for (const a of s.attachmentsFor(list.id)) if (a.id !== keep) await s.removeAttachment(a.id);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function remove() {
    // goes to the Trash with its tasks; the message that follows offers Undo
    await deleteList(list.id);
    onDeleted();
  }

  const tileStyle = { '--list-color': color } as CSSProperties;
  return (
    <Modal title="Edit list" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        {!list.isInbox && sections.length > 0 && (
          <label className="field">
            <span>Section</span>
            <select value={section} onChange={(e) => setSection(e.target.value)}>
              <option value="">None</option>
              {sections.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {!list.isInbox && (
          <label className="check-field">
            <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} />
            <span>
              Notes list
              <span className="muted small"> Items can't be completed: for things to refer back to. They can still have a reminder.</span>
            </span>
          </label>
        )}
        <div className="field">
          <span>Color</span>
          <ColorPicker value={color} onChange={setColor} label="List color" />
        </div>
        <div className="field">
          <span>Icon</span>
          <div className="icon-grid" role="radiogroup" aria-label="List icon">
            {LIST_ICONS.map((i) => (
              <button
                type="button"
                key={i.id}
                role="radio"
                aria-checked={icon === i.id}
                aria-label={i.label}
                title={i.label}
                className={icon === i.id ? 'on' : ''}
                onClick={() => setIcon(i.id)}
              >
                <ListIcon list={{ icon: i.id, color }} size={20} />
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Background</span>
          <div className="bg-tiles" role="radiogroup" aria-label="Background">
            <button
              type="button"
              role="radio"
              aria-checked={bg.kind === 'none'}
              className={`bg-tile none ${bg.kind === 'none' ? 'active' : ''}`}
              onClick={() => setBg({ kind: 'none' })}
            >
              <span>None</span>
            </button>
            {BACKGROUND_PRESETS.map((p) => (
              <button
                type="button"
                key={p.id}
                role="radio"
                aria-checked={bg.kind === 'preset' && bg.preset === p.id}
                className={`bg-tile bg-${p.id} ${bg.kind === 'preset' && bg.preset === p.id ? 'active' : ''}`}
                style={tileStyle}
                onClick={() => setBg({ kind: 'preset', preset: p.id })}
              >
                <span>{p.label}</span>
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={bg.kind === 'image'}
              className={`bg-tile photo ${bg.kind === 'image' ? 'active' : ''}`}
              style={photoPreview ? { backgroundImage: `url("${photoPreview}")` } : undefined}
              onClick={() => fileInput.current?.click()}
            >
              <span>{photoPreview ? 'Change photo' : 'Photo…'}</span>
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) setBg({ kind: 'image', file });
                e.target.value = '';
              }}
            />
          </div>
          {bg.kind === 'image' && (
            <label className="fade-row">
              <span className="muted small">Fade</span>
              <input type="range" min={0} max={90} step={5} value={fade} onChange={(e) => setFade(Number(e.target.value))} />
              <span className="muted small">{fade}%</span>
            </label>
          )}
          <p className="muted small">
            {bg.kind === 'image'
              ? 'Your photo is encrypted on this device before it syncs, like any attachment. Fade softens it so tasks stay easy to read.'
              : 'Patterns use the list\'s color.'}
          </p>
        </div>
        <ErrorText error={error} />
        <div className="row spread">
          {!list.isInbox ? (
            <button
              type="button"
              className="btn danger"
              onClick={remove}
              disabled={busy}
              title={`Moves the list and its ${count} ${count === 1 ? 'task' : 'tasks'} to the Trash`}
            >
              Delete list
            </button>
          ) : (
            <span className="muted small">The Inbox can't be deleted.</span>
          )}
          <button className="btn primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
