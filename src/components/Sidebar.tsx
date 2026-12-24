import { useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { useDndMonitor } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ErrorText, errorMessage, Icon, Modal } from './ui';
import { ListIcon } from './ListIcon';
import { onSearchKey } from './Search';
import { useDragClickGuard } from './dnd';
import { useTaskDrop, type DropTo } from './DragArea';
import { useStore } from '../lib/store';
import type { ListEntity, SectionEntity } from '../lib/types';
import { loadCollapsed, saveCollapsed, sectionSort, sidebarDrop, sidebarRows } from '../lib/sections';
import { dueState, localDate } from '../lib/dates';
import { inMyDay } from '../lib/myDay';
import { withoutNotes } from '../lib/notes';
import { getSyncStatus, subscribeSync, syncNow, type SyncStatus } from '../lib/sync';

import type { View } from '../lib/nav';
export type { View };

export function Sidebar({
  view,
  onView,
  query,
  onQuery,
  onSettings,
  open,
  dragging = false,
  onClose,
}: {
  view: View;
  onView: (v: View) => void;
  /** The search text; typing here opens the search view. */
  query: string;
  onQuery: (q: string) => void;
  onSettings: () => void;
  open: boolean;
  /** Being slid open or closed with a finger (the backdrop shows meanwhile). */
  dragging?: boolean;
  onClose: () => void;
}) {
  const s = useStore();
  const tasks = s.tasks().filter((t) => !t.done);
  const todo = withoutNotes(tasks, s.lists()); // notes lists count their notes, but not in the to-do views
  const today = localDate();
  const counts = {
    myday: todo.filter((t) => inMyDay(t, today)).length,
    today: todo.filter((t) => ['overdue', 'today'].includes(dueState(t) ?? '')).length,
    upcoming: todo.filter((t) => t.due && t.due > today).length,
    important: todo.filter((t) => t.important).length,
    all: todo.length,
  };
  const [adding, setAdding] = useState<'list' | 'section' | null>(null);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<SectionEntity | null>(null);

  // sections fold away; which are folded is remembered on this device only
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const toggle = (id: string) => {
    const next = new Set(collapsed);
    if (!next.delete(id)) next.add(id);
    setCollapsed(next);
    saveCollapsed(next);
  };

  // drag to reorder lists, file them under sections, and reorder sections (in App's DragArea)
  const clicks = useDragClickGuard();
  const lists = s.lists();
  const inbox = lists.find((l) => l.isInbox);
  const rows = sidebarRows(
    lists.filter((l) => !l.isInbox),
    s.sections(),
    collapsed,
  );
  const countFor = (listId: string) => tasks.filter((t) => t.listId === listId).length;
  const mine = (data: unknown) => (data as { type?: string } | undefined)?.type === 'sidebar';
  useDndMonitor({
    onDragStart: ({ active }) => mine(active.data.current) && clicks.onDragStart(),
    onDragCancel: ({ active }) => mine(active.data.current) && clicks.onDragFinish(),
    onDragEnd: ({ active, over }) => {
      if (!mine(active.data.current)) return;
      clicks.onDragFinish();
      if (!over) return;
      // saves update the sidebar straight away, so the drop doesn't snap back
      const drop = sidebarDrop(rows, String(active.id), String(over.id));
      if (drop?.kind === 'list') void s.placeList(drop.listId, drop.sectionId, drop.prevId, drop.nextId);
      if (drop?.kind === 'section') void s.placeSection(drop.sectionId, drop.prevId, drop.nextId);
    },
  });

  async function add(e: FormEvent) {
    e.preventDefault();
    const what = adding;
    setAdding(null);
    setName('');
    if (!name.trim()) return;
    if (what === 'section') await s.createSection(name.trim());
    else {
      const list = await s.createList(name.trim());
      onView(`list:${list.id}`);
    }
  }

  const item = (v: View, icon: string, label: string, count?: number, list?: ListEntity, drop?: DropTo) => (
    <NavItem key={v} active={view === v} onClick={() => onView(v)} drop={drop}>
      {list ? <ListIcon list={list} /> : <Icon name={icon} />}
      <span className="nav-label">{label}</span>
      {list?.share && <SharedMark />}
      {count ? <span className="count">{count}</span> : null}
    </NavItem>
  );

  return (
    <>
      {(open || dragging) && <div className="drawer-backdrop" onClick={onClose} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        {/* on phones, search is a button in the top bar instead */}
        <label className="sidebar-search">
          <Icon name="search" size={16} />
          <input
            id="sidebar-search"
            type="search"
            value={view === 'search' ? query : ''}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => onSearchKey(e, query, onQuery)}
            placeholder="Search"
            aria-label="Search all lists"
            title="Search all lists (/ or Ctrl+K)"
          />
        </label>
        <nav>
          {item('myday', 'sunrise', 'My Day', counts.myday, undefined, { kind: 'myday' })}
          {item('today', 'sun', 'Today', counts.today)}
          {item('upcoming', 'calendar', 'Upcoming', counts.upcoming)}
          {item('important', 'flag', 'Important', counts.important, undefined, { kind: 'important' })}
          {item('all', 'layers', 'All tasks', counts.all)}
          {item('completed', 'checkCircle', 'Completed')}
          {item('stats', 'chart', 'Stats')}
          {/* only once something is shared (or while it's open), so it doesn't clutter the menu */}
          {(view === 'shared' || s.lists().some((l) => l.share)) && item('shared', 'link', 'Shared')}
          {item('trash', 'trash', 'Trash')}
        </nav>
        <div className="nav-section">
          <span>Lists</span>
          <button className="icon-btn small" onClick={() => setAdding('section')} aria-label="New section" title="New section">
            <Icon name="folderPlus" size={16} />
          </button>
          <button className="icon-btn small" onClick={() => setAdding('list')} aria-label="New list" title="New list">
            <Icon name="plus" size={16} />
          </button>
        </div>
        <nav className="lists">
          {inbox && item(`list:${inbox.id}`, 'list', inbox.name, countFor(inbox.id), inbox, { kind: 'list', listId: inbox.id })}
          <SortableContext items={rows.map((r) => r.id)} strategy={verticalListSortingStrategy}>
            {rows.map((r) =>
              r.kind === 'list' ? (
                <SortableListItem
                  key={r.id}
                  id={r.id}
                  active={view === `list:${r.id}`}
                  inSection={!!r.sectionId}
                  onClick={clicks.guard(() => onView(`list:${r.id}`))}
                >
                  <ListIcon list={r.list} />
                  <span className="nav-label">{r.list.name}</span>
                  {r.list.share && <SharedMark />}
                  {countFor(r.id) ? <span className="count">{countFor(r.id)}</span> : null}
                </SortableListItem>
              ) : (
                <SortableSection
                  key={r.id}
                  id={r.id}
                  name={r.section.name}
                  collapsed={r.collapsed}
                  count={r.lists.reduce((n, l) => n + countFor(l.id), 0)}
                  onToggle={clicks.guard(() => toggle(r.section.id))}
                  onEdit={() => setEditing(r.section)}
                />
              ),
            )}
          </SortableContext>
          {adding && (
            <form onSubmit={add} className="new-list">
              <input
                autoFocus
                value={name}
                placeholder={adding === 'section' ? 'Section name' : 'List name'}
                aria-label={adding === 'section' ? 'Section name' : 'List name'}
                onChange={(e) => setName(e.target.value)}
                onBlur={add}
              />
            </form>
          )}
        </nav>
        <footer className="sidebar-footer">
          <SyncBadge />
          <button className="icon-btn" onClick={onSettings} aria-label="Settings">
            <Icon name="settings" />
          </button>
        </footer>
      </aside>
      {/* outside the drawer, whose slide transform would trap a full-screen dialog */}
      {editing && <EditSection section={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** A sidebar button that tasks can also be dropped on, when `drop` says what that does. */
function NavItem({ active, onClick, drop, children }: { active: boolean; onClick: () => void; drop?: DropTo; children: ReactNode }) {
  return drop ? (
    <DroppableNavItem active={active} onClick={onClick} drop={drop}>
      {children}
    </DroppableNavItem>
  ) : (
    <button className={`nav-item ${active ? 'active' : ''}`} onClick={onClick}>
      {children}
    </button>
  );
}

function DroppableNavItem({ active, onClick, drop, children }: { active: boolean; onClick: () => void; drop: DropTo; children: ReactNode }) {
  const target = useTaskDrop(drop);
  return (
    <button ref={target.ref} className={`nav-item ${active ? 'active' : ''} ${target.over ? 'drop-over' : ''}`} onClick={onClick}>
      {children}
    </button>
  );
}

/** Beside a list's count: it has a share link (sharedList.ts). */
function SharedMark() {
  return (
    <span className="shared-mark-nav" title="Shared by link">
      <Icon name="link" size={13} />
      <span className="visually-hidden">{' '}shared by link</span>
    </span>
  );
}

function SortableListItem({
  id,
  active,
  inSection,
  onClick,
  children,
}: {
  id: string;
  active: boolean;
  inSection: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id, data: { type: 'sidebar' } });
  const target = useTaskDrop({ kind: 'list', listId: id });
  return (
    <button
      ref={(node) => {
        setNodeRef(node);
        target.ref(node);
      }}
      className={`nav-item sortable ${inSection ? 'in-section' : ''} ${active ? 'active' : ''} ${isDragging ? 'dragging' : ''} ${target.over ? 'drop-over' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onClick={onClick}
      title="Drag to reorder"
      {...listeners}
    >
      {children}
    </button>
  );
}

/** A section's heading: tap to fold or unfold, drag to move the section, pencil to rename or delete. */
function SortableSection({
  id,
  name,
  collapsed,
  count,
  onToggle,
  onEdit,
}: {
  id: string;
  name: string;
  collapsed: boolean;
  /** Open tasks in the section's lists, shown while it is folded. */
  count: number;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id, data: { type: 'sidebar' } });
  return (
    <div
      ref={setNodeRef}
      className={`section-head ${isDragging ? 'dragging' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...listeners}
    >
      <button className="section-toggle" onClick={onToggle} aria-expanded={!collapsed} title="Fold or unfold; drag to move">
        <span className={`section-chevron ${collapsed ? '' : 'open'}`}>
          <Icon name="chevron" size={14} />
        </span>
        <span className="nav-label">{name}</span>
        {collapsed && count ? <span className="count">{count}</span> : null}
      </button>
      <button className="icon-btn small section-edit" onClick={onEdit} aria-label={`Edit section ${name}`} title="Rename or delete">
        <Icon name="edit" size={14} />
      </button>
    </div>
  );
}

function EditSection({ section, onClose }: { section: SectionEntity; onClose: () => void }) {
  const s = useStore();
  const [name, setName] = useState(section.name);
  const [error, setError] = useState<string | null>(null);
  const count = s.listsIn(section.id).length;
  // the latest version, so the sort shows as soon as it is picked
  const sort = sectionSort(s.get(section.id) as SectionEntity | undefined);
  const run = (fn: () => Promise<void>) => async () => {
    try {
      await fn();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <Modal title="Edit section" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => s.renameSection(section.id, name))();
        }}
      >
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <div className="field">
          <span>Sort lists</span>
          <div className="segmented" role="radiogroup" aria-label="Sort lists">
            {(
              [
                ['manual', 'Manual'],
                ['az', 'A–Z'],
                ['za', 'Z–A'],
              ] as const
            ).map(([value, label]) => (
              <button
                type="button"
                key={value}
                role="radio"
                aria-checked={sort === value}
                className={sort === value ? 'on' : ''}
                onClick={() => void s.setSectionSort(section.id, value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="muted small">
          {sort === 'manual' ? 'Drag lists to order them. ' : 'Your drag order is kept for when you switch back to Manual. '}
          Drag lists onto the section's heading to file them here, or pick a section in a list's settings.
        </p>
        <ErrorText error={error} />
        <div className="row spread">
          <button
            type="button"
            className="btn danger"
            onClick={run(() => s.deleteSection(section.id))}
            title={count ? `Its ${count} ${count === 1 ? 'list stays' : 'lists stay'}, outside any section` : undefined}
          >
            Delete section
          </button>
          <button className="btn primary" disabled={!name.trim()}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribeSync, getSyncStatus);
}

function SyncBadge() {
  const st = useSyncStatus();
  const label: Record<SyncStatus['state'], string> = {
    off: 'Local only',
    'signed-out': 'Sync: signed out',
    idle: st.lastSync ? `Synced ${new Date(st.lastSync).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'Sync on',
    syncing: 'Syncing…',
    offline: 'Offline',
    error: 'Sync error',
    'vault-mismatch': 'Sync needs attention',
  };
  const bad = st.state === 'error' || st.state === 'vault-mismatch';
  return (
    <button
      className={`sync-badge ${bad ? 'bad' : ''}`}
      data-state={st.state}
      title={st.error ?? ''}
      onClick={() => void syncNow()}
      disabled={st.state === 'off' || st.state === 'signed-out'}
    >
      <Icon name={st.state === 'off' || st.state === 'offline' ? 'cloudOff' : 'cloud'} size={16} />
      {label[st.state]}
    </button>
  );
}
