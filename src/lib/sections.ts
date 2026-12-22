/**
 * Sidebar sections (for example Personal and Work): headings that group lists and fold away.
 * Pure and tested (sections.test.ts); saving is in store.ts and the sidebar in Sidebar.tsx.
 *
 * The sidebar is one flat column of rows: lists without a section first, then each section's
 * heading followed by its lists (none while it is folded). Dragging works on that column, so a
 * list dropped below a heading joins that section, and a heading dragged alone reorders sections.
 */
import type { ListEntity, SectionEntity } from './types';
import { compareText } from './text';

export type SidebarRow =
  | { kind: 'list'; id: string; list: ListEntity; sectionId: string | null }
  | { kind: 'section'; id: string; section: SectionEntity; lists: ListEntity[]; collapsed: boolean };

export const sectionRowId = (sectionId: string) => `section:${sectionId}`;

export type SectionSort = NonNullable<SectionEntity['sort']>;

/** A section's sort, read defensively (missing or unknown means manual). */
export function sectionSort(section: Pick<SectionEntity, 'sort'> | undefined): SectionSort {
  return section?.sort === 'az' || section?.sort === 'za' ? section.sort : 'manual';
}


/**
 * A section's lists in the order shown. `lists` come in manual order, which also breaks ties
 * between equal names; that order is kept, so switching back to Manual restores it.
 */
/**
 * Lists grouped for pickers such as the task panel's List, in the sidebar's order: first those in
 * no section (the Inbox leading), then each section that has lists. `lists` and `sections` come in
 * order, as for sidebarRows; a section's own sort applies, and folded sections still show.
 */
export interface ListGroup {
  section: SectionEntity | null;
  lists: ListEntity[];
}

export function listGroups(lists: ListEntity[], sections: SectionEntity[]): ListGroup[] {
  const rows = sidebarRows(lists.filter((l) => !l.isInbox), sections, new Set());
  const groups: ListGroup[] = [
    { section: null, lists: [...lists.filter((l) => l.isInbox), ...rows.flatMap((r) => (r.kind === 'list' && !r.sectionId ? [r.list] : []))] },
    ...rows.flatMap((r) => (r.kind === 'section' ? [{ section: r.section, lists: r.lists }] : [])),
  ];
  return groups.filter((g) => g.lists.length);
}

export function sortLists(lists: ListEntity[], sort: SectionSort): ListEntity[] {
  if (sort === 'manual') return lists;
  const dir = sort === 'az' ? 1 : -1;
  return lists.map((l, i) => ({ l, i })).sort((a, b) => dir * compareText(a.l.name, b.l.name) || a.i - b.i).map((x) => x.l);
}

/** The section a list is filed under, or null when it has none or that section is gone. */
export function sectionOf(list: ListEntity, sections: SectionEntity[]): string | null {
  return list.sectionId && !list.isInbox && sections.some((s) => s.id === list.sectionId) ? list.sectionId : null;
}

/** The rows the sidebar shows. `lists` are in order and exclude the Inbox; `sections` are in order. */
export function sidebarRows(lists: ListEntity[], sections: SectionEntity[], collapsed: ReadonlySet<string>): SidebarRow[] {
  const rows: SidebarRow[] = lists
    .filter((l) => !sectionOf(l, sections))
    .map((list) => ({ kind: 'list', id: list.id, list, sectionId: null }));
  for (const section of sections) {
    const inside = sortLists(
      lists.filter((l) => sectionOf(l, sections) === section.id),
      sectionSort(section),
    );
    const folded = collapsed.has(section.id);
    rows.push({ kind: 'section', id: sectionRowId(section.id), section, lists: inside, collapsed: folded });
    if (!folded) for (const list of inside) rows.push({ kind: 'list', id: list.id, list, sectionId: section.id });
  }
  return rows;
}

/** Where a dragged row ends up: its section (for lists) and its new neighbours there. */
export type SidebarDrop =
  | { kind: 'list'; listId: string; sectionId: string | null; prevId: string | null; nextId: string | null }
  | { kind: 'section'; sectionId: string; prevId: string | null; nextId: string | null };

/**
 * The result of dropping row `activeId` on row `overId`, as dnd-kit's sortable list shows it:
 * dragged down, a row lands after the one it is over; dragged up, before it. A list dropped on a
 * folded section's heading goes to the end of that section. Null when nothing changes.
 */
export function sidebarDrop(rows: SidebarRow[], activeId: string, overId: string): SidebarDrop | null {
  const from = rows.findIndex((r) => r.id === activeId);
  const to = rows.findIndex((r) => r.id === overId);
  if (from < 0 || to < 0 || from === to) return null;
  const active = rows[from];
  const over = rows[to];

  if (active.kind === 'section') {
    const moved = arrayMove(rows, from, to).filter((r): r is Extract<SidebarRow, { kind: 'section' }> => r.kind === 'section');
    const at = moved.findIndex((r) => r.id === activeId);
    const before = rows.filter((r) => r.kind === 'section').map((r) => r.id);
    if (moved.map((r) => r.id).join() === before.join()) return null;
    return { kind: 'section', sectionId: active.section.id, prevId: moved[at - 1]?.section.id ?? null, nextId: moved[at + 1]?.section.id ?? null };
  }

  if (over.kind === 'section' && over.collapsed) {
    const last = over.lists.filter((l) => l.id !== active.id).at(-1);
    if (active.sectionId === over.section.id) return null;
    if (sectionSort(over.section) !== 'manual') return { kind: 'list', listId: active.id, sectionId: over.section.id, prevId: null, nextId: null };
    return { kind: 'list', listId: active.id, sectionId: over.section.id, prevId: last?.id ?? null, nextId: null };
  }

  const moved = arrayMove(rows, from, to);
  const at = moved.findIndex((r) => r.id === activeId);
  let sectionId: string | null = null;
  for (let i = at - 1; i >= 0; i--) {
    const r = moved[i];
    if (r.kind === 'section') {
      sectionId = r.section.id;
      break;
    }
  }
  // a section sorted by name keeps its order: a list can join it, but not be placed within it
  const target = rows.find((r) => r.kind === 'section' && r.section.id === sectionId);
  if (target?.kind === 'section' && sectionSort(target.section) !== 'manual') {
    return sectionId === active.sectionId ? null : { kind: 'list', listId: active.id, sectionId, prevId: null, nextId: null };
  }
  const prev = moved[at - 1];
  const next = moved[at + 1];
  return {
    kind: 'list',
    listId: active.id,
    sectionId,
    prevId: prev?.kind === 'list' ? prev.id : null,
    nextId: next?.kind === 'list' ? next.id : null,
  };
}

function arrayMove<T>(items: T[], from: number, to: number): T[] {
  const out = [...items];
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  return out;
}

// ---------- folded sections (remembered per device) ----------

const COLLAPSED_KEY = 'todo-collapsed-sections';

export function loadCollapsed(): Set<string> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Only ids are kept here, never names: localStorage isn't encrypted. */
export function saveCollapsed(ids: ReadonlySet<string>) {
  localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...ids]));
}
