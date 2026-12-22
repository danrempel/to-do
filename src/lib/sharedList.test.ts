import { describe, expect, it } from 'vitest';
import {
  decryptSharedList,
  encryptSharedList,
  newListShare,
  readListShare,
  shareFingerprint,
  shareFromHash,
  shareLink,
  snapshotList,
} from './sharedList';
import type { ListEntity, TaskEntity } from './types';

const list: ListEntity = { id: 'L', type: 'list', name: 'Groceries', color: '#10b981', order: 1, createdAt: 1, updatedAt: 5 };
const task = (id: string, patch: Partial<TaskEntity> = {}): TaskEntity => ({
  id,
  type: 'task',
  listId: 'L',
  title: id,
  notes: '',
  due: null,
  dueTime: null,
  done: false,
  doneAt: null,
  createdAt: 1,
  updatedAt: 1,
  ...patch,
});

describe('share links', () => {
  it('round-trips a new share through its link', () => {
    const share = newListShare();
    expect(readListShare(share)).toEqual(share);
    const link = shareLink('https://todo.example', share);
    expect(link.startsWith('https://todo.example/shared#')).toBe(true);
    expect(shareFromHash(new URL(link).hash)).toEqual(share);
  });

  it('makes a different id and key every time', () => {
    const a = newListShare();
    const b = newListShare();
    expect(a.id).not.toBe(b.id);
    expect(a.key).not.toBe(b.key);
  });

  it('rejects damaged links', () => {
    expect(shareFromHash('')).toBeNull();
    expect(shareFromHash('#abc.def')).toBeNull();
    const { id, key } = newListShare();
    expect(shareFromHash(`#${id}`)).toBeNull();
    expect(shareFromHash(`#${id}.${key.slice(1)}`)).toBeNull();
    expect(readListShare({ id, key: 5 })).toBeNull();
  });
});

describe('snapshotList', () => {
  it('keeps only the open tasks of the list, in its order, flagged first', () => {
    const tasks = [
      task('b', { due: '2026-12-24' }),
      task('a', { due: '2026-12-22' }),
      task('flag', { important: true }),
      task('done', { done: true, doneAt: 2 }),
      task('trashed', { trashedAt: 3 }),
      task('other', { listId: 'X' }),
    ];
    expect(snapshotList(list, tasks, 9).tasks.map((t) => t.title)).toEqual(['flag', 'a', 'b']);
  });

  it('carries what a reader needs and nothing internal', () => {
    const t = task('t', {
      notes: 'two litres',
      due: '2026-12-22',
      dueTime: '09:00',
      repeat: { unit: 'week', every: 1 },
      checklist: [{ id: 'c1', text: 'oat', done: true }],
      myDay: '2026-12-21',
      snoozed: { until: 1, due: 'x' },
    });
    const snap = snapshotList({ ...list, icon: 'cart' }, [t], 9);
    expect(snap).toEqual({
      v: 1,
      name: 'Groceries',
      color: '#10b981',
      icon: 'cart',
      at: 9,
      tasks: [
        {
          title: 't',
          notes: 'two litres',
          due: '2026-12-22',
          dueTime: '09:00',
          repeat: { unit: 'week', every: 1 },
          checklist: [{ text: 'oat', done: true }],
        },
      ],
    });
  });

  it("doesn't show repeats in a notes list", () => {
    const snap = snapshotList({ ...list, notes: true }, [task('n', { repeat: { unit: 'day', every: 1 } })], 9);
    expect(snap.notes).toBe(true);
    expect(snap.tasks[0].repeat).toBeUndefined();
  });
});

describe('shareFingerprint', () => {
  it('changes when the list or one of its open tasks changes, and holds no content', () => {
    const tasks = [task('a', { title: 'secret words' }), task('b')];
    const fp = shareFingerprint(list, tasks);
    expect(fp).not.toContain('secret');
    expect(shareFingerprint(list, [...tasks].reverse())).toBe(fp);
    expect(shareFingerprint({ ...list, updatedAt: 6 }, tasks)).not.toBe(fp);
    expect(shareFingerprint(list, [tasks[0], { ...tasks[1], updatedAt: 2 }])).not.toBe(fp);
    expect(shareFingerprint(list, [tasks[0], { ...tasks[1], listId: 'X', updatedAt: 2 }])).not.toBe(fp);
  });
});

describe('encryption', () => {
  it('opens only with its own link', async () => {
    const share = newListShare();
    const snap = snapshotList(list, [task('milk')], 9);
    const data = await encryptSharedList(share, snap);
    expect(data).not.toContain('milk');
    expect(await decryptSharedList(share, data)).toEqual(snap);
    await expect(decryptSharedList({ ...share, key: newListShare().key }, data)).rejects.toThrow();
    // the same key under another id is refused too (the id is bound in)
    await expect(decryptSharedList({ ...share, id: newListShare().id }, data)).rejects.toThrow();
  });
});
