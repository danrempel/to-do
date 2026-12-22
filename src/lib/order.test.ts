import { describe, expect, it } from 'vitest';
import { orderBetween } from './store';
import { byDue, byManual, byTitle, dropTarget, importantFirst, listOrder, listSort } from './dates';
import type { TaskEntity } from './types';

const task = (id: string, order: number | undefined, createdAt: number) =>
  ({ id, order, createdAt }) as unknown as TaskEntity;

describe('byManual (manual task order)', () => {
  it('sorts by the dragged order', () => {
    const tasks = [task('c', 3, 1), task('a', 1, 2), task('b', 2.5, 3)];
    expect(tasks.sort(byManual).map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });

  it('puts tasks without an order first, newest first', () => {
    const tasks = [task('ordered', 1, 1), task('old', undefined, 5), task('new', undefined, 9)];
    expect(tasks.sort(byManual).map((t) => t.id)).toEqual(['new', 'old', 'ordered']);
  });

  it('breaks ties by creation, newest first', () => {
    const tasks = [task('x', 1, 1), task('y', 1, 2)];
    expect(tasks.sort(byManual).map((t) => t.id)).toEqual(['y', 'x']);
  });
});

describe('orderBetween (list drag and drop)', () => {
  it('splits the gap between two neighbours', () => {
    expect(orderBetween(1, 2)).toBe(1.5);
    expect(orderBetween(1.5, 2)).toBe(1.75);
  });

  it('handles the ends of the list', () => {
    expect(orderBetween(undefined, 3)).toBe(2); // dropped first
    expect(orderBetween(3, undefined)).toBe(4); // dropped last
    expect(orderBetween(undefined, undefined)).toBe(1); // only list
  });

  it('asks for a renumber when there is no room', () => {
    expect(orderBetween(2, 2)).toBeNull(); // neighbours share a value (e.g. after merging devices)
    expect(orderBetween(1, 1 + 1e-9)).toBeNull();
  });

  it('survives many drops into the same spot before needing a renumber', () => {
    let lo = 1;
    const hi = 2;
    let drops = 0;
    for (let o = orderBetween(lo, hi); o !== null; o = orderBetween(lo, hi)) {
      lo = o;
      drops++;
    }
    expect(drops).toBeGreaterThan(15);
  });
});

describe('importantFirst (flagged tasks on top of a list)', () => {
  const t = (id: string, order: number, important?: boolean) =>
    ({ id, order, createdAt: 0, ...(important ? { important } : {}) }) as unknown as TaskEntity;

  it('puts flagged tasks first, each group keeping the manual order', () => {
    const tasks = [t('a', 1), t('F2', 4, true), t('b', 2), t('F1', 3, true), t('c', 5)];
    expect(tasks.sort(importantFirst(byManual)).map((x) => x.id)).toEqual(['F1', 'F2', 'a', 'b', 'c']);
  });

  it('works with the due-date sort and treats a missing flag as not important', () => {
    const due = (id: string, d: string | null, important?: boolean) =>
      ({ id, due: d, dueTime: null, createdAt: 0, ...(important !== undefined ? { important } : {}) }) as unknown as TaskEntity;
    const tasks = [due('soon', '2026-01-01'), due('later!', '2026-03-01', true), due('none', null, false), due('none!', null, true)];
    expect(tasks.sort(importantFirst(byDue)).map((x) => x.id)).toEqual(['later!', 'none!', 'soon', 'none']);
  });
});

describe('byDue', () => {
  const task = (id: string, due: string | null, createdAt: number, dueTime: string | null = null) =>
    ({ id, due, dueTime, createdAt }) as unknown as TaskEntity;

  it('puts dated tasks first, earliest first, and undated ones after them, newest first', () => {
    const tasks = [
      task('old undated', null, 1),
      task('later', '2026-03-01', 2),
      task('new undated', null, 5),
      task('soon, no time', '2026-01-01', 3),
      task('soon, 9am', '2026-01-01', 4, '09:00'),
      task('middle undated', null, 3),
    ];
    expect(tasks.sort(byDue).map((x) => x.id)).toEqual(['soon, 9am', 'soon, no time', 'later', 'new undated', 'middle undated', 'old undated']);
  });

  it('keeps tasks due at the same moment oldest first', () => {
    const tasks = [task('second', '2026-01-01', 2, '09:00'), task('first', '2026-01-01', 1, '09:00')];
    expect(tasks.sort(byDue).map((x) => x.id)).toEqual(['first', 'second']);
  });
});

describe('dropTarget (dragging in a flagged-first list)', () => {
  const t = (id: string, important?: boolean) => ({ id, ...(important ? { important } : {}) }) as unknown as TaskEntity;
  const shown = [t('F1', true), t('F2', true), t('a'), t('b'), t('c')];

  it('drops next to the task it was dropped on, within a group', () => {
    expect(dropTarget(shown, 'c', 'a')).toBe('a');
    expect(dropTarget(shown, 'F2', 'F1')).toBe('F1');
  });

  it('keeps a task in its own group when dropped on the other one', () => {
    expect(dropTarget(shown, 'c', 'F1')).toBe('a'); // top of the unflagged tasks
    expect(dropTarget(shown, 'F1', 'b')).toBe('F2'); // bottom of the flagged tasks
  });
});

describe('sorting tasks by title', () => {
  const t = (id: string, title: string, createdAt = 0, important = false) =>
    ({ id, title, createdAt, important, due: null, dueTime: null }) as unknown as TaskEntity;
  const tasks = () => [t('b', 'buy milk'), t('a', 'Apple pie'), t('n10', 'Note 10'), t('n2', 'note 2'), t('x', '!Urgent'), t('e', 'Éclair')];

  it('A–Z ignores capitals and accents, counts numbers naturally, symbols first; Z–A reverses', () => {
    expect(tasks().sort(byTitle(1)).map((x) => x.id)).toEqual(['x', 'a', 'b', 'e', 'n2', 'n10']);
    expect(tasks().sort(byTitle(-1)).map((x) => x.id)).toEqual(['n10', 'n2', 'e', 'b', 'a', 'x']);
  });

  it('equal titles: newest first', () => {
    expect([t('old', 'Same', 1), t('new', 'same', 2)].sort(byTitle(1)).map((x) => x.id)).toEqual(['new', 'old']);
  });

  it('flagged tasks still come first', () => {
    const list = [t('z', 'Zebra', 0, true), t('a', 'Apple'), t('m', 'Mango', 0, true)];
    expect(list.sort(importantFirst(byTitle(1))).map((x) => x.id)).toEqual(['m', 'z', 'a']);
  });

  it("a list's sort is read defensively", () => {
    expect(listSort({})).toBe('due');
    expect(listSort({ sort: 'az' })).toBe('az');
    expect(listSort({ sort: 'sideways' as 'az' })).toBe('due');
    expect(listOrder({ sort: 'manual' })).toBe(byManual);
    expect(listOrder({})).toBe(byDue);
  });
});
