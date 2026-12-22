import { describe, expect, it } from 'vitest';
import { listGroups, sectionOf, sectionRowId, sidebarDrop, sidebarRows } from './sections';
import type { ListEntity, SectionEntity } from './types';

const list = (id: string, order: number, sectionId?: string): ListEntity => ({
  type: 'list',
  id,
  name: id,
  color: '#000',
  order,
  createdAt: 0,
  updatedAt: 0,
  ...(sectionId ? { sectionId } : {}),
});
const section = (id: string, order: number): SectionEntity => ({ type: 'section', id, name: id, order, createdAt: 0, updatedAt: 0 });

const P = section('P', 1);
const W = section('W', 2);
// A and B have no section; C and D are Personal; E is Work; F's section was deleted
const LISTS = [list('A', 1), list('B', 2), list('C', 3, 'P'), list('D', 4, 'P'), list('E', 5, 'W'), list('F', 6, 'gone')];
const ids = (rows: ReturnType<typeof sidebarRows>) => rows.map((r) => r.id);

describe('sidebarRows', () => {
  it('lists without a section first, then each heading with its lists', () => {
    expect(ids(sidebarRows(LISTS, [P, W], new Set()))).toEqual(['A', 'B', 'F', 'section:P', 'C', 'D', 'section:W', 'E']);
  });
  it('a folded section shows only its heading, which still knows its lists', () => {
    const rows = sidebarRows(LISTS, [P, W], new Set(['P']));
    expect(ids(rows)).toEqual(['A', 'B', 'F', 'section:P', 'section:W', 'E']);
    const p = rows.find((r) => r.id === 'section:P');
    expect(p?.kind === 'section' && p.lists.map((l) => l.id)).toEqual(['C', 'D']);
  });
  it('a list whose section is gone, or the Inbox, has no section', () => {
    expect(sectionOf(LISTS[5], [P, W])).toBeNull();
    expect(sectionOf({ ...list('I', 0, 'P'), isInbox: true }, [P, W])).toBeNull();
    expect(sectionOf(LISTS[2], [P, W])).toBe('P');
  });
});

describe('sidebarDrop', () => {
  const open = sidebarRows(LISTS, [P, W], new Set());

  it('reordering within the lists without a section', () => {
    expect(sidebarDrop(open, 'A', 'B')).toEqual({ kind: 'list', listId: 'A', sectionId: null, prevId: 'B', nextId: 'F' });
  });

  it('dragged down onto a heading: first list of that section', () => {
    expect(sidebarDrop(open, 'B', sectionRowId('P'))).toEqual({ kind: 'list', listId: 'B', sectionId: 'P', prevId: null, nextId: 'C' });
  });

  it('dragged up onto a heading: last list before it', () => {
    expect(sidebarDrop(open, 'E', sectionRowId('W'))).toEqual({ kind: 'list', listId: 'E', sectionId: 'P', prevId: 'D', nextId: null });
    expect(sidebarDrop(open, 'C', sectionRowId('P'))).toEqual({ kind: 'list', listId: 'C', sectionId: null, prevId: 'F', nextId: null });
  });

  it('onto a list in another section: joins it there', () => {
    expect(sidebarDrop(open, 'A', 'D')).toEqual({ kind: 'list', listId: 'A', sectionId: 'P', prevId: 'D', nextId: null });
    expect(sidebarDrop(open, 'E', 'C')).toEqual({ kind: 'list', listId: 'E', sectionId: 'P', prevId: null, nextId: 'C' });
  });

  it('onto a folded heading: the end of that section', () => {
    const folded = sidebarRows(LISTS, [P, W], new Set(['P']));
    expect(sidebarDrop(folded, 'A', sectionRowId('P'))).toEqual({ kind: 'list', listId: 'A', sectionId: 'P', prevId: 'D', nextId: null });
    expect(sidebarDrop(folded, 'E', sectionRowId('P'))).toEqual({ kind: 'list', listId: 'E', sectionId: 'P', prevId: 'D', nextId: null });
  });

  it('into an empty section', () => {
    const empty = section('X', 3);
    const rows = sidebarRows(LISTS, [P, W, empty], new Set());
    expect(sidebarDrop(rows, 'A', sectionRowId('X'))).toEqual({ kind: 'list', listId: 'A', sectionId: 'X', prevId: null, nextId: null });
  });

  it('a heading dragged reorders sections only', () => {
    expect(sidebarDrop(open, sectionRowId('W'), sectionRowId('P'))).toEqual({ kind: 'section', sectionId: 'W', prevId: null, nextId: 'P' });
    expect(sidebarDrop(open, sectionRowId('P'), 'E')).toEqual({ kind: 'section', sectionId: 'P', prevId: 'W', nextId: null });
    // moved among lists but still in the same order relative to the other heading: nothing to save
    expect(sidebarDrop(open, sectionRowId('P'), 'A')).toBeNull();
  });

  it('nothing changes when dropped on itself or nowhere', () => {
    expect(sidebarDrop(open, 'A', 'A')).toBeNull();
    expect(sidebarDrop(open, 'A', 'nope')).toBeNull();
  });
});

describe('sorting a section by name', () => {
  const named = (id: string, name: string, order: number, sectionId?: string) => ({ ...list(id, order, sectionId), name });
  const S = (sort: SectionEntity['sort']) => ({ ...section('S', 1), sort });
  const L = [named('a', 'banana', 1, 'S'), named('b', 'Apple', 2, 'S'), named('c', 'list 10', 3, 'S'), named('d', 'List 2', 4, 'S'), named('e', 'Éclair', 5, 'S'), named('x', 'Zed', 6)];
  const names = (rows: ReturnType<typeof sidebarRows>) => rows.map((r) => (r.kind === 'list' ? r.list.name : `[${r.section.name}]`));

  it('A–Z and Z–A ignore capitals and accents, and count numbers naturally; manual keeps drag order', () => {
    expect(names(sidebarRows(L, [S('az')], new Set()))).toEqual(['Zed', '[S]', 'Apple', 'banana', 'Éclair', 'List 2', 'list 10']);
    expect(names(sidebarRows(L, [S('za')], new Set()))).toEqual(['Zed', '[S]', 'list 10', 'List 2', 'Éclair', 'banana', 'Apple']);
    expect(names(sidebarRows(L, [S('manual')], new Set()))).toEqual(['Zed', '[S]', 'banana', 'Apple', 'list 10', 'List 2', 'Éclair']);
    expect(names(sidebarRows(L, [{ ...section('S', 1), sort: 'bogus' as 'az' }], new Set()))).toEqual(names(sidebarRows(L, [S('manual')], new Set())));
  });

  it('dragging within a sorted section changes nothing; joining one ignores the drop position', () => {
    const rows = sidebarRows(L, [S('az')], new Set());
    expect(sidebarDrop(rows, 'b', 'e')).toBeNull();
    expect(sidebarDrop(rows, 'x', 'c')).toEqual({ kind: 'list', listId: 'x', sectionId: 'S', prevId: null, nextId: null });
    // and leaving it works as usual
    expect(sidebarDrop(rows, 'b', 'x')).toEqual({ kind: 'list', listId: 'b', sectionId: null, prevId: null, nextId: 'x' });
    const folded = sidebarRows(L, [S('za')], new Set(['S']));
    expect(sidebarDrop(folded, 'x', sectionRowId('S'))).toEqual({ kind: 'list', listId: 'x', sectionId: 'S', prevId: null, nextId: null });
  });
});

describe('listGroups', () => {
  const l = (name: string, sectionId?: string, isInbox = false) =>
    ({ id: name, type: 'list', name, order: 0, updatedAt: 0, ...(sectionId ? { sectionId } : {}), ...(isInbox ? { isInbox } : {}) }) as ListEntity;
  const sec = (id: string, name: string, order: number) => ({ id, type: 'section', name, order, updatedAt: 0 }) as SectionEntity;
  const shape = (g: ReturnType<typeof listGroups>) => g.map((x) => [x.section?.name ?? null, x.lists.map((y) => y.name)]);

  it('follows the sidebar: the Inbox, lists in no section, then each section with lists, in order', () => {
    const sections = [sec('w', 'Work', 1), sec('p', 'personal', 2), sec('e', 'Empty', 3)];
    // in manual order, as the store gives them; the Inbox may come anywhere
    const lists = [l('zebra'), l('Reports', 'w'), l('Inbox', undefined, true), l('Éclair'), l('apple', 'w'), l('Groceries', 'p'), l('Banana')];
    expect(shape(listGroups(lists, sections))).toEqual([
      [null, ['Inbox', 'zebra', 'Éclair', 'Banana']],
      ['Work', ['Reports', 'apple']],
      ['personal', ['Groceries']],
    ]);
  });

  it("applies a section's own sort, as the sidebar does", () => {
    const work = { ...sec('w', 'Work', 1), sort: 'az' } as SectionEntity;
    expect(shape(listGroups([l('Reports', 'w'), l('apple', 'w')], [work]))).toEqual([['Work', ['apple', 'Reports']]]);
  });

  it('treats a list in a deleted section as in none', () => {
    expect(shape(listGroups([l('b'), l('a', 'gone')], []))).toEqual([[null, ['b', 'a']]]);
  });
});
