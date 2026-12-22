import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { store } from './store';
import { db } from './db';
import { decryptJson } from './crypto';
import type { TaskEntity } from './types';
import { deleteTask, toggleDone, undoLast } from './undo';

let key: CryptoKey;

beforeEach(async () => {
  await db.records.clear();
  key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await store.open(key);
});

const onDisk = async (id: string) => {
  const r = await db.records.get(id);
  return r && !r.deleted ? decryptJson<TaskEntity>(key, r.data, id) : null;
};

describe('store saves', () => {
  it('quick changes that build on each other all survive, in memory and on disk', async () => {
    const list = await store.createList('Trip');
    const task = await store.createTask({ title: 'Pack', listId: list.id });
    // three changes in a row, each reading the latest version, without waiting for the disk
    const pending: Promise<unknown>[] = [];
    for (const word of ['Passport', 'Charger', 'Sunscreen']) {
      const current = store.get(task.id) as TaskEntity;
      pending.push(store.save({ ...current, notes: current.notes ? `${current.notes}, ${word}` : word }));
    }
    await Promise.all(pending);
    expect((store.get(task.id) as TaskEntity).notes).toBe('Passport, Charger, Sunscreen');
    expect((await onDisk(task.id))?.notes).toBe('Passport, Charger, Sunscreen');
  });

  it('the newest version is what ends up on disk, even with many quick saves', async () => {
    const list = await store.createList('L');
    const task = await store.createTask({ title: 't', listId: list.id });
    await Promise.all(Array.from({ length: 20 }, (_, i) => store.save({ ...(store.get(task.id) as TaskEntity), title: `v${i}` })));
    expect((await onDisk(task.id))?.title).toBe('v19');
  });

  it('a delete right after a save is not undone by the save finishing late', async () => {
    const list = await store.createList('L');
    const task = await store.createTask({ title: 't', listId: list.id });
    const save = store.save({ ...task, title: 'edited' });
    const remove = store.purgeTask(task.id);
    await Promise.all([save, remove]);
    expect(store.get(task.id)).toBeUndefined();
    expect((await db.records.get(task.id))?.deleted).toBe(true);
  });
});

describe('important flag', () => {
  it('flags and unflags; an unflagged task carries no field, like tasks from older versions', async () => {
    const list = await store.createList('L');
    const task = await store.createTask({ title: 't', listId: list.id });
    await store.setImportant(task, true);
    expect((await onDisk(task.id))?.important).toBe(true);
    await store.setImportant(store.get(task.id) as TaskEntity, false);
    expect(await onDisk(task.id)).not.toHaveProperty('important');
  });

  it('a repeating task stays flagged when it moves to its next date', async () => {
    const list = await store.createList('L');
    const task = await store.createTask({
      title: 'Bins',
      listId: list.id,
      due: '2026-01-05',
      important: true,
      repeat: { unit: 'week', every: 1 },
    });
    await store.setDone(task, true, '2026-01-05');
    const next = store.get(task.id) as TaskEntity;
    expect(next).toMatchObject({ done: false, due: '2026-01-12', important: true });
  });
});

describe('Trash', () => {
  const ids = (ts: { id: string }[]) => ts.map((t) => t.id).sort();

  it('a deleted task leaves the lists but stays restorable, attachments and all', async () => {
    const list = await store.createList('Home');
    const task = await store.createTask({ title: 'Fix tap', listId: list.id });
    const att = await store.save({ type: 'attachment', id: 'att-1', taskId: task.id, name: 'tap.jpg', mime: 'image/jpeg', size: 1, width: 1, height: 1, thumb: '', createdAt: 1, updatedAt: 1 } as const);
    await store.trashTask(task.id);
    expect(store.tasks().some((t) => t.id === task.id)).toBe(false);
    expect(store.live(task.id)).toBeUndefined();
    expect(ids(store.trash().tasks)).toEqual([task.id]);
    expect((await onDisk(task.id))?.trashedAt).toBeGreaterThan(0); // an ordinary encrypted change, so it syncs
    expect(store.get(att.id)).toBeDefined();

    await store.restoreTask(task.id);
    const back = store.get(task.id) as TaskEntity;
    expect(back.trashedAt).toBeUndefined();
    expect(back.listId).toBe(list.id);
    expect(store.trash().tasks).toEqual([]);
  });

  it('a task whose list is gone is restored to the Inbox', async () => {
    const inbox = await store.createList('Inbox', true);
    const list = await store.createList('Trip');
    const task = await store.createTask({ title: 'Passport', listId: list.id });
    await store.trashTask(task.id);
    await store.purgeList(list.id);
    await store.restoreTask(task.id);
    expect((store.get(task.id) as TaskEntity).listId).toBe(inbox.id);
  });

  it('a deleted list takes its tasks along, and restoring it brings back only those', async () => {
    await store.createList('Inbox', true);
    const list = await store.createList('Work');
    const a = await store.createTask({ title: 'a', listId: list.id });
    const b = await store.createTask({ title: 'b', listId: list.id });
    await store.trashTask(b.id); // deleted on its own, earlier
    await store.trashList(list.id);
    expect(store.lists().some((l) => l.id === list.id)).toBe(false);
    const trash = store.trash();
    expect(trash.lists.map((l) => [l.list.id, ids(l.tasks)])).toEqual([[list.id, [a.id]]]);
    expect(ids(trash.tasks)).toEqual([b.id]);

    await store.restoreList(list.id);
    expect(store.lists().some((l) => l.id === list.id)).toBe(true);
    expect(ids(store.tasks())).toEqual([a.id]);
    expect(ids(store.trash().tasks)).toEqual([b.id]);
  });

  it("the Inbox can't be deleted", async () => {
    const inbox = await store.createList('Inbox', true);
    await store.trashList(inbox.id);
    expect(store.lists()[0].id).toBe(inbox.id);
  });

  it('deleting forever leaves tombstones, attachments included', async () => {
    const list = await store.createList('L');
    const task = await store.createTask({ title: 't', listId: list.id });
    await store.save({ type: 'attachment', id: 'att-2', taskId: task.id, name: 'f.pdf', mime: 'application/pdf', size: 1, width: 0, height: 0, thumb: '', createdAt: 1, updatedAt: 1 } as const);
    await store.trashTask(task.id);
    await store.emptyTrash();
    expect(store.get(task.id)).toBeUndefined();
    expect((await db.records.get(task.id))?.deleted).toBe(true);
    expect((await db.records.get('att-2'))?.deleted).toBe(true);
  });

  it('empties itself of anything older than 30 days', async () => {
    await store.createList('Inbox', true);
    const list = await store.createList('L');
    const old = await store.createTask({ title: 'old', listId: list.id });
    const recent = await store.createTask({ title: 'recent', listId: list.id });
    await store.save({ ...old, trashedAt: Date.now() - 31 * 86_400_000 });
    await store.trashTask(recent.id);
    await store.purgeOldTrash();
    expect(store.get(old.id)).toBeUndefined();
    expect(ids(store.trash().tasks)).toEqual([recent.id]);
  });
});

describe('Undo', () => {
  it('undoes completing a task, and deleting one', async () => {
    const list = await store.createList('L');
    const task = await store.createTask({ title: 'Call', listId: list.id });
    await toggleDone(task.id);
    expect((store.get(task.id) as TaskEntity).done).toBe(true);
    await undoLast();
    expect((store.get(task.id) as TaskEntity).done).toBe(false);

    await deleteTask(task.id);
    expect(store.live(task.id)).toBeUndefined();
    await undoLast();
    expect(store.live(task.id)).toBeDefined();
  });

  it('undoing a repeating task puts it back on its date with its ticks, and drops the completed copy', async () => {
    const list = await store.createList('L');
    const task = await store.createTask({
      title: 'Bins',
      listId: list.id,
      due: '2020-01-06',
      repeat: { unit: 'week', every: 1 },
      checklist: [{ id: 's1', text: 'Recycling', done: true }],
    });
    await toggleDone(task.id);
    const moved = store.get(task.id) as TaskEntity;
    expect(moved.due).not.toBe('2020-01-06');
    expect(store.tasks().filter((t) => t.repeatOf === task.id)).toHaveLength(1);

    await undoLast();
    const back = store.get(task.id) as TaskEntity;
    expect(back).toMatchObject({ due: '2020-01-06', done: false, checklist: [{ id: 's1', text: 'Recycling', done: true }] });
    expect(store.allTasks().filter((t) => t.repeatOf === task.id)).toHaveLength(0);
  });

  it('a new action replaces the previous Undo, which then stays done', async () => {
    const list = await store.createList('L');
    const a = await store.createTask({ title: 'a', listId: list.id });
    const b = await store.createTask({ title: 'b', listId: list.id });
    await toggleDone(a.id);
    await toggleDone(b.id);
    await undoLast();
    expect((store.get(a.id) as TaskEntity).done).toBe(true);
    expect((store.get(b.id) as TaskEntity).done).toBe(false);
    await undoLast(); // nothing left to undo
    expect((store.get(a.id) as TaskEntity).done).toBe(true);
  });
});

describe('sidebar sections', () => {
  const names = (sectionId: string | null) => store.listsIn(sectionId).map((l) => l.name);

  it('files lists under sections and moves them between and within', async () => {
    await store.createList('Inbox', true);
    const [a, b, c] = [await store.createList('A'), await store.createList('B'), await store.createList('C')];
    const work = await store.createSection('Work');
    await store.placeList(b.id, work.id, null, null);
    await store.placeList(c.id, work.id, b.id, null);
    expect(names(null)).toEqual(['A']);
    expect(names(work.id)).toEqual(['B', 'C']);
    await store.placeList(c.id, work.id, null, b.id); // reorder inside
    expect(names(work.id)).toEqual(['C', 'B']);
    await store.moveListToSection(a.id, work.id); // the Edit list dialog: to the end
    expect(names(work.id)).toEqual(['C', 'B', 'A']);
    await store.placeList(b.id, null, null, null); // out again
    expect(names(null)).toEqual(['B']);
    expect((await onDisk(b.id) as unknown as { sectionId?: string } | null)?.sectionId).toBeUndefined();
  });

  it('renumbers a section when there is no room between two lists', async () => {
    const work = await store.createSection('Work');
    const [a, b, c] = [await store.createList('A'), await store.createList('B'), await store.createList('C')];
    for (const l of [a, b, c]) await store.moveListToSection(l.id, work.id);
    // squeeze: give A and B the same order, then drop C between them
    await store.save({ ...(store.get(b.id) as typeof b), order: (store.get(a.id) as typeof a).order });
    await store.placeList(c.id, work.id, a.id, b.id);
    expect(names(work.id)).toEqual(['A', 'C', 'B']);
  });

  it('the Inbox never goes into a section', async () => {
    const inbox = await store.createList('Inbox', true);
    const work = await store.createSection('Work');
    await store.placeList(inbox.id, work.id, null, null);
    expect(names(work.id)).toEqual([]);
  });

  it('deleting a section keeps its lists, outside any section; sections reorder', async () => {
    const [p, w] = [await store.createSection('Personal'), await store.createSection('Work')];
    const a = await store.createList('A');
    await store.moveListToSection(a.id, w.id);
    await store.placeSection(w.id, null, p.id);
    expect(store.sections().map((x) => x.name)).toEqual(['Work', 'Personal']);
    await store.deleteSection(w.id);
    expect(store.sections().map((x) => x.name)).toEqual(['Personal']);
    expect(names(null)).toEqual(['A']);
    expect((await db.records.get(w.id))?.deleted).toBe(true);
  });

  it('a list filed under a section that is gone shows without one', async () => {
    const a = await store.createList('A');
    await store.save({ ...a, sectionId: 'deleted-on-another-device' });
    expect(names(null)).toEqual(['A']);
  });
});

describe('section sort', () => {
  it('a list joining a section sorted by name goes to the end of its manual order, which is kept', async () => {
    const s = await store.createSection('Work');
    const [b, a, c] = [await store.createList('B'), await store.createList('A'), await store.createList('C')];
    await store.moveListToSection(b.id, s.id);
    await store.moveListToSection(a.id, s.id);
    await store.setSectionSort(s.id, 'az');
    expect((store.get(s.id) as { sort?: string }).sort).toBe('az');
    await store.placeList(c.id, s.id, null, b.id); // dropped "before B": position is ignored
    expect(store.listsIn(s.id).map((l) => l.name)).toEqual(['B', 'A', 'C']); // manual order, kept for later
    await store.setSectionSort(s.id, 'manual');
    expect('sort' in (store.get(s.id) as object)).toBe(false);
  });
});

describe('task sort', () => {
  it('switching from A–Z to Manual starts from the A–Z order; by due date drops the field', async () => {
    const list = await store.createList('L');
    for (const title of ['Cherry', 'apple', 'Banana']) await store.createTask({ title, listId: list.id });
    await store.setListSort(store.get(list.id) as typeof list, 'az');
    expect((store.get(list.id) as typeof list).sort).toBe('az');
    expect(store.openTasksOf(list.id).map((t) => t.title)).toEqual(['apple', 'Banana', 'Cherry']);
    await store.setListSort(store.get(list.id) as typeof list, 'manual');
    expect(store.openTasksOf(list.id).map((t) => t.title)).toEqual(['apple', 'Banana', 'Cherry']);
    await store.setListSort(store.get(list.id) as typeof list, 'due');
    expect('sort' in (store.get(list.id) as object)).toBe(false);
  });
});

describe('moving several tasks', () => {
  it('into a manual list they go to the top in the order given; tasks already there are left alone', async () => {
    const from = await store.createList('From');
    const to = await store.createList('To');
    await store.setListSort(store.get(to.id) as typeof to, 'manual');
    await store.createTask({ title: 'Old', listId: to.id });
    const a = await store.createTask({ title: 'A', listId: from.id });
    const b = await store.createTask({ title: 'B', listId: from.id });
    const there = await store.createTask({ title: 'There', listId: to.id });
    await store.moveTasksToList([a.id, b.id, there.id], to.id);
    expect(store.openTasksOf(to.id).map((t) => t.title)).toEqual(['A', 'B', 'There', 'Old']);
    expect(store.openTasksOf(from.id)).toEqual([]);
  });
});

describe('My Day', () => {
  it('adding and removing drops the field when off; a repeating task leaves My Day when it moves on', async () => {
    const list = await store.createList('MD');
    const t = await store.createTask({ title: 'Water plants', listId: list.id, due: '2026-12-20', repeat: { unit: 'day', every: 1 } });
    await store.setMyDay(store.get(t.id) as typeof t, true, '2026-12-20');
    expect((store.get(t.id) as typeof t).myDay).toBe('2026-12-20');
    const moved = await store.setDone(store.get(t.id) as typeof t, true, '2026-12-20');
    const next = store.get(t.id) as typeof t;
    const copy = store.get(moved!.copyId) as typeof t;
    expect(next.due).toBe('2026-12-21');
    expect('myDay' in next).toBe(false);
    expect(copy.myDay).toBe('2026-12-20'); // shows as done in today's My Day
    await store.setMyDay(next, true, '2026-12-20');
    await store.setMyDay(store.get(t.id) as typeof t, false);
    expect('myDay' in (store.get(t.id) as object)).toBe(false);
  });
});
