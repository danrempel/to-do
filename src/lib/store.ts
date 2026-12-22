import { useSyncExternalStore } from 'react';
import { db, getMeta, setMeta } from './db';
import { decryptJson, encryptJson, uuid } from './crypto';
import type { AttachmentEntity, Entity, ListEntity, SectionEntity, TaskEntity, WireRecord } from './types';
import { LIST_COLORS } from './types';
import { isNote } from './notes';
import { listOrder, listSort, localDate, type ListSort } from './dates';
import { nextDue, readRepeat } from './repeat';
import { readChecklist, resetChecklist } from './checklist';
import { sectionOf, sectionSort, type SectionSort } from './sections';

/** Last-writer-wins: an incoming version replaces ours only if it is strictly newer. */
export function isNewer(incomingUpdatedAt: number, localUpdatedAt: number | undefined): boolean {
  return localUpdatedAt === undefined || incomingUpdatedAt > localUpdatedAt;
}

/**
 * Order value for an item dropped between two neighbours (either may be missing at the ends).
 * Returns null when the gap is too small to split, or the neighbours share a value: renumber then.
 */
export function orderBetween(prev: number | undefined, next: number | undefined): number | null {
  if (prev === undefined && next === undefined) return 1;
  if (prev === undefined) return next! - 1;
  if (next === undefined) return prev + 1;
  if (next - prev < 1e-6) return null;
  return (prev + next) / 2;
}

type Listener = () => void;

/** How long deleted tasks and lists stay in the Trash. */
export const TRASH_DAYS = 30;

/**
 * Holds the decrypted data in memory while the app is unlocked.
 * Every change is encrypted and written to IndexedDB straight away.
 */
class Store {
  private key: CryptoKey | null = null;
  private readonly entities = new Map<string, Entity>();
  private readonly listeners = new Set<Listener>();
  private version = 0;
  /** The last pending disk write per record, so writes to one record land in order. */
  private readonly writes = new Map<string, Promise<void>>();

  /** Run a disk write for a record after any earlier write to it has finished. */
  private queueWrite(id: string, write: () => Promise<void>): Promise<void> {
    const run = (this.writes.get(id) ?? Promise.resolve()).catch(() => {}).then(write);
    this.writes.set(id, run);
    const done = () => {
      if (this.writes.get(id) === run) this.writes.delete(id);
    };
    run.then(done, done);
    return run;
  }

  /** Called after every local change (sync hooks in here). */
  onLocalChange: (() => void) | null = null;

  get unlocked(): boolean {
    return this.key !== null;
  }

  getKey(): CryptoKey {
    if (!this.key) throw new Error('Locked');
    return this.key;
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getVersion = () => this.version;

  emit() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  async open(key: CryptoKey) {
    this.key = key;
    this.entities.clear();
    const records = await db.records.toArray();
    for (const r of records) {
      if (r.deleted) continue;
      try {
        this.entities.set(r.id, await decryptJson<Entity>(key, r.data, r.id));
      } catch {
        console.warn('Could not decrypt record', r.id);
      }
    }
    this.emit();
  }

  close() {
    this.key = null;
    this.entities.clear();
    this.emit();
  }

  // ---------- queries ----------

  get(id: string): Entity | undefined {
    return this.entities.get(id);
  }

  all(): Entity[] {
    return [...this.entities.values()];
  }

  /** Lists, not counting those in the Trash. */
  lists(): ListEntity[] {
    return this.all()
      .filter((e): e is ListEntity => e.type === 'list' && !e.trashedAt)
      .sort((a, b) => Number(!!b.isInbox) - Number(!!a.isInbox) || a.order - b.order || a.createdAt - b.createdAt);
  }

  inbox(): ListEntity | undefined {
    return this.lists().find((l) => l.isInbox) ?? this.lists()[0];
  }

  /** Tasks, not counting those in the Trash. */
  tasks(): TaskEntity[] {
    return this.allTasks().filter((t) => !t.trashedAt);
  }

  /** Every task, including those in the Trash. */
  allTasks(): TaskEntity[] {
    return this.all().filter((e): e is TaskEntity => e.type === 'task');
  }

  /** A task or list, or undefined if it's missing or in the Trash. */
  live(id: string): Entity | undefined {
    const e = this.entities.get(id);
    return e && (e.type === 'attachment' || e.type === 'section' || !e.trashedAt) ? e : undefined;
  }

  /**
   * What the Trash shows: deleted lists (each with the tasks deleted along with it) and tasks
   * deleted on their own, most recent first.
   */
  trash(): { lists: { list: ListEntity; tasks: TaskEntity[] }[]; tasks: TaskEntity[] } {
    const all = this.allTasks();
    const lists = this.all()
      .filter((e): e is ListEntity => e.type === 'list' && !!e.trashedAt)
      .map((list) => ({ list, tasks: all.filter((t) => t.listId === list.id && t.trashedWith === list.id) }));
    const tasks = all.filter((t) => t.trashedAt && !t.trashedWith);
    const newest = (a: { trashedAt?: number }, b: { trashedAt?: number }) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0);
    return { lists: lists.sort((a, b) => newest(a.list, b.list)), tasks: tasks.sort(newest) };
  }

  attachmentsFor(taskId: string): AttachmentEntity[] {
    return this.all()
      .filter((e): e is AttachmentEntity => e.type === 'attachment' && e.taskId === taskId)
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  // ---------- mutations ----------

  async save<T extends Entity>(entity: T): Promise<T> {
    const key = this.getKey();
    const prev = this.entities.get(entity.id);
    const updatedAt = Math.max(Date.now(), (prev?.updatedAt ?? 0) + 1);
    const next = { ...entity, updatedAt };
    // Memory first, so a quick follow-up change (another subtask, a tick while notes auto-save)
    // builds on this one instead of on the version before it. The disk writes are queued per
    // record, because two encryptions could otherwise finish in the wrong order.
    this.entities.set(next.id, next);
    this.emit();
    await this.queueWrite(next.id, async () => {
      const data = await encryptJson(key, next, next.id);
      await db.records.put({ id: next.id, updatedAt, deleted: false, data, dirty: 1 });
    });
    this.onLocalChange?.();
    return next;
  }

  private async tombstone(id: string) {
    const prev = this.entities.get(id);
    const updatedAt = Math.max(Date.now(), (prev?.updatedAt ?? 0) + 1);
    this.entities.delete(id);
    // queued behind any pending save, so a late save can't bring the record back
    await this.queueWrite(id, () => db.records.put({ id, updatedAt, deleted: true, data: '', dirty: 1 }).then(() => {}));
    if (prev?.type === 'attachment') {
      await db.blobs.delete(id);
      const pending = (await getMeta<string[]>('pendingBlobDeletes')) ?? [];
      await setMeta('pendingBlobDeletes', [...pending, id]);
    }
  }

  async removeAttachment(id: string) {
    await this.tombstone(id);
    this.emit();
    this.onLocalChange?.();
  }

  // The Trash: deleting marks a task or list with trashedAt (an ordinary encrypted change that
  // syncs), keeping its attachments, so it can be restored. Deleting forever, by hand or after
  // TRASH_DAYS, leaves tombstones as before.

  async trashTask(taskId: string) {
    const task = this.get(taskId) as TaskEntity | undefined;
    if (task?.type !== 'task' || task.trashedAt) return;
    await this.save<TaskEntity>({ ...task, trashedAt: Date.now() });
  }

  /** Bring a task back; to the Inbox if its list is gone. */
  async restoreTask(taskId: string) {
    const task = this.get(taskId) as TaskEntity | undefined;
    if (task?.type !== 'task' || !task.trashedAt) return;
    const { trashedAt: _a, trashedWith: _w, ...rest } = task;
    const listId = this.live(rest.listId)?.type === 'list' ? rest.listId : (this.inbox()?.id ?? rest.listId);
    await this.save<TaskEntity>({ ...rest, listId });
  }

  /** Delete a task and its attachments for good. */
  async purgeTask(taskId: string) {
    for (const a of this.attachmentsFor(taskId)) await this.tombstone(a.id);
    await this.tombstone(taskId);
    this.emit();
    this.onLocalChange?.();
  }

  /** Move a list and its tasks to the Trash. The Inbox can't be deleted. */
  async trashList(listId: string) {
    const list = this.get(listId) as ListEntity | undefined;
    if (list?.type !== 'list' || list.isInbox || list.trashedAt) return;
    const now = Date.now();
    for (const t of this.tasks().filter((t) => t.listId === listId)) {
      await this.save<TaskEntity>({ ...t, trashedAt: now, trashedWith: listId });
    }
    await this.save<ListEntity>({ ...list, trashedAt: now });
  }

  /** Bring back a list and the tasks deleted with it. */
  async restoreList(listId: string) {
    const list = this.get(listId) as ListEntity | undefined;
    if (list?.type !== 'list' || !list.trashedAt) return;
    const { trashedAt: _a, ...rest } = list;
    await this.save<ListEntity>(rest);
    for (const t of this.allTasks().filter((t) => t.trashedWith === listId)) {
      const { trashedAt: _t, trashedWith: _w, ...task } = t;
      await this.save<TaskEntity>(task);
    }
  }

  /** Delete a list for good, with the tasks deleted along with it and its background photo. */
  async purgeList(listId: string) {
    // also any task added to it on another device after it was deleted
    for (const t of this.allTasks().filter((t) => t.listId === listId && (t.trashedWith === listId || !t.trashedAt))) {
      for (const a of this.attachmentsFor(t.id)) await this.tombstone(a.id);
      await this.tombstone(t.id);
    }
    for (const a of this.attachmentsFor(listId)) await this.tombstone(a.id);
    await this.tombstone(listId);
    this.emit();
    this.onLocalChange?.();
  }

  async emptyTrash() {
    const { lists, tasks } = this.trash();
    for (const { list } of lists) await this.purgeList(list.id);
    for (const t of tasks) await this.purgeTask(t.id);
  }

  /** Delete for good whatever has been in the Trash for more than TRASH_DAYS. */
  async purgeOldTrash(now = Date.now()) {
    if (!this.unlocked) return;
    const cutoff = now - TRASH_DAYS * 86_400_000;
    const { lists, tasks } = this.trash();
    for (const { list } of lists) if (list.trashedAt! < cutoff) await this.purgeList(list.id);
    for (const t of tasks) if (t.trashedAt! < cutoff) await this.purgeTask(t.id);
  }

  createList(name: string, isInbox = false): Promise<ListEntity> {
    const lists = this.lists();
    const now = Date.now();
    return this.save<ListEntity>({
      type: 'list',
      id: uuid(),
      name,
      color: isInbox ? LIST_COLORS[0] : LIST_COLORS[lists.length % LIST_COLORS.length],
      order: lists.reduce((m, l) => Math.max(m, l.order), 0) + 1,
      isInbox: isInbox || undefined,
      createdAt: now,
      updatedAt: now,
    });
  }

  /**
   * Drag and drop: move `activeId` to where `overId` is, within `items` (in their displayed order).
   * Usually saves just the moved item, with an order value between its new neighbours.
   */
  private async moveWithin<T extends ListEntity | TaskEntity>(items: T[], activeId: string, overId: string) {
    const from = items.findIndex((i) => i.id === activeId);
    const to = items.findIndex((i) => i.id === overId);
    if (from < 0 || to < 0 || from === to) return;
    const reordered = [...items];
    const [item] = reordered.splice(from, 1);
    reordered.splice(to, 0, item);

    const order = orderBetween(reordered[to - 1]?.order, reordered[to + 1]?.order);
    if (order !== null) {
      await this.save({ ...item, order });
      return;
    }
    // no room between the neighbours (or they share a value): renumber, saving only what changes
    for (let i = 0; i < reordered.length; i++) {
      if (reordered[i].order !== i + 1) await this.save({ ...reordered[i], order: i + 1 });
    }
  }

  /** Move a list in the sidebar. The Inbox always stays first. */
  moveList(activeId: string, overId: string) {
    return this.moveWithin(this.lists().filter((l) => !l.isInbox), activeId, overId);
  }

  // ---------- sidebar sections (see sections.ts) ----------

  sections(): SectionEntity[] {
    return this.all()
      .filter((e): e is SectionEntity => e.type === 'section')
      .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  }

  createSection(name: string): Promise<SectionEntity> {
    const now = Date.now();
    const order = this.sections().reduce((m, x) => Math.max(m, x.order), 0) + 1;
    return this.save<SectionEntity>({ type: 'section', id: uuid(), name, order, createdAt: now, updatedAt: now });
  }

  async renameSection(id: string, name: string) {
    const section = this.get(id);
    if (section?.type === 'section' && name.trim()) await this.save({ ...section, name: name.trim() });
  }

  /** Order a section's lists as dragged, A–Z or Z–A. Manual drops the field (the default). */
  async setSectionSort(id: string, sort: SectionSort) {
    const section = this.get(id);
    if (section?.type !== 'section') return;
    const { sort: _old, ...rest } = section;
    await this.save<SectionEntity>(sort === 'manual' ? rest : { ...rest, sort });
  }

  /** Remove a section. Its lists stay, now without a section (lists in the Trash too). */
  async deleteSection(id: string) {
    for (const e of this.all()) {
      if (e.type === 'list' && e.sectionId === id) {
        const { sectionId: _s, ...rest } = e;
        await this.save<ListEntity>(rest);
      }
    }
    await this.tombstone(id);
    this.emit();
    this.onLocalChange?.();
  }

  /** The lists in a section (null: without one), in sidebar order. */
  listsIn(sectionId: string | null): ListEntity[] {
    const sections = this.sections();
    return this.lists().filter((l) => !l.isInbox && sectionOf(l, sections) === sectionId);
  }

  /**
   * File a list under a section (null: none), between two lists of that section (either may be
   * null at the ends). Usually saves just that list; renumbers the section when there's no room.
   */
  async placeList(listId: string, sectionId: string | null, prevId: string | null, nextId: string | null) {
    const list = this.get(listId);
    if (list?.type !== 'list' || list.isInbox) return;
    const { sectionId: _old, ...rest } = list;
    const filed: ListEntity = sectionId ? { ...rest, sectionId } : rest;
    const others = this.listsIn(sectionId).filter((l) => l.id !== listId);
    // a section sorted by name shows lists alphabetically; keep its manual order for later by
    // putting a newcomer at the end of it
    if (sectionId && sectionSort(this.get(sectionId) as SectionEntity | undefined) !== 'manual') {
      prevId = others.at(-1)?.id ?? null;
      nextId = null;
    }
    const prev = others.find((l) => l.id === prevId);
    const next = others.find((l) => l.id === nextId);
    const order = orderBetween(prev?.order, next?.order);
    if (order !== null) {
      await this.save<ListEntity>({ ...filed, order });
      return;
    }
    const at = prev ? others.indexOf(prev) + 1 : next ? others.indexOf(next) : others.length;
    const sequence = [...others.slice(0, at), filed, ...others.slice(at)];
    for (let i = 0; i < sequence.length; i++) {
      const l = sequence[i];
      if (l === filed || l.order !== i + 1) await this.save<ListEntity>({ ...l, order: i + 1 });
    }
  }

  /** File a list at the end of a section (null: none), as the Edit list dialog does. */
  moveListToSection(listId: string, sectionId: string | null) {
    const last = this.listsIn(sectionId).filter((l) => l.id !== listId).at(-1);
    return this.placeList(listId, sectionId, last?.id ?? null, null);
  }

  /** Move a section between two others (either may be null at the ends). */
  async placeSection(sectionId: string, prevId: string | null, nextId: string | null) {
    const section = this.get(sectionId);
    if (section?.type !== 'section') return;
    const others = this.sections().filter((x) => x.id !== sectionId);
    const prev = others.find((x) => x.id === prevId);
    const next = others.find((x) => x.id === nextId);
    const order = orderBetween(prev?.order, next?.order);
    if (order !== null) {
      await this.save<SectionEntity>({ ...section, order });
      return;
    }
    const at = prev ? others.indexOf(prev) + 1 : next ? others.indexOf(next) : others.length;
    const sequence = [...others.slice(0, at), section, ...others.slice(at)];
    for (let i = 0; i < sequence.length; i++) {
      if (sequence[i] === section || sequence[i].order !== i + 1) await this.save<SectionEntity>({ ...sequence[i], order: i + 1 });
    }
  }

  /** Open tasks of a list, in the order the list shows them. */
  openTasksOf(listId: string): TaskEntity[] {
    const list = this.get(listId) as ListEntity | undefined;
    return this.tasks()
      .filter((t) => t.listId === listId && !t.done)
      .sort(listOrder(list));
  }

  /** Move a task within a manually sorted list. */
  moveTask(listId: string, activeId: string, overId: string) {
    return this.moveWithin(this.openTasksOf(listId), activeId, overId);
  }

  /**
   * Move several tasks to a list. Into a manually sorted list they go to the top, keeping the
   * order given (the first ends up first).
   */
  async moveTasksToList(ids: string[], listId: string) {
    const target = this.get(listId) as ListEntity | undefined;
    if (target?.type !== 'list') return;
    const tasks = ids
      .map((id) => this.get(id) as TaskEntity | undefined)
      .filter((t): t is TaskEntity => t?.type === 'task' && t.listId !== listId);
    const manual = target.sort === 'manual';
    let top = manual ? this.topOrderIn(listId) - tasks.length + 1 : 0;
    await Promise.all(tasks.map((t) => this.save<TaskEntity>({ ...t, listId, ...(manual ? { order: top++ } : {}) })));
  }

  /** Order value that puts a task at the top of a manually sorted list. */
  topOrderIn(listId: string): number {
    const orders = this.openTasksOf(listId)
      .map((t) => t.order)
      .filter((o): o is number => o !== undefined);
    return orders.length ? Math.min(...orders) - 1 : 1;
  }

  /**
   * Switch a list between due-date and manual sorting. Switching to manual keeps the order the
   * tasks are shown in right now, so nothing jumps around.
   */
  async setListSort(list: ListEntity, sort: ListSort) {
    if (listSort(list) === sort) return;
    if (sort === 'manual') {
      // Manual starts from the order the list showed until now (by due date or by title)
      const current = this.tasks()
        .filter((t) => t.listId === list.id && !t.done)
        .sort(listOrder(list));
      for (let i = 0; i < current.length; i++) {
        if (current[i].order !== i + 1) await this.save({ ...current[i], order: i + 1 });
      }
    }
    // by due date is the default: drop the field, as older versions expect
    const { sort: _old, ...rest } = list;
    await this.save<ListEntity>(sort === 'due' ? rest : { ...rest, sort });
  }

  createTask(fields: Partial<TaskEntity> & { title: string; listId: string }): Promise<TaskEntity> {
    const now = Date.now();
    const list = this.get(fields.listId) as ListEntity | undefined;
    return this.save<TaskEntity>({
      type: 'task',
      id: uuid(),
      notes: '',
      due: null,
      dueTime: null,
      done: false,
      doneAt: null,
      // manual lists: new tasks appear at the top, right under the "Add a task" box
      order: list?.sort === 'manual' ? this.topOrderIn(list.id) : undefined,
      createdAt: now,
      updatedAt: now,
      ...fields,
    });
  }

  /** Add a task to today's My Day, or take it out (tasks not in it don't carry the field). */
  setMyDay(task: TaskEntity, on: boolean, today = localDate()): Promise<TaskEntity> {
    const { myDay: _was, ...rest } = task;
    return this.save<TaskEntity>(on ? { ...rest, myDay: today } : rest);
  }

  /** Remind again at `until` instead of the due time (until the due date or time changes). */
  snooze(task: TaskEntity, until: number): Promise<TaskEntity> {
    if (!task.due || !task.dueTime) return Promise.resolve(task);
    return this.save<TaskEntity>({ ...task, snoozed: { until, due: `${task.due} ${task.dueTime}` } });
  }

  /** Flag or unflag a task as important (unflagged tasks don't carry the field). */
  setImportant(task: TaskEntity, important: boolean): Promise<TaskEntity> {
    const { important: _was, ...rest } = task;
    return this.save<TaskEntity>(important ? { ...rest, important: true } : rest);
  }

  /**
   * Complete or reopen a task. A repeating task isn't closed: it moves on to its next date, and
   * a completed copy (without attachments) is kept so the occurrence shows in Completed.
   * When the task repeated, returns its new due date and the completed copy's id (for Undo).
   */
  async setDone(task: TaskEntity, done: boolean, today = localDate()): Promise<{ due: string | null; copyId: string } | null> {
    // notes can't be completed (notes.ts)
    if (done && isNote(task, this.get(task.listId) as ListEntity | undefined)) return null;
    const repeat = readRepeat(task.repeat);
    if (!done || !repeat || task.done) {
      await this.save({ ...task, done, doneAt: done ? Date.now() : null });
      return null;
    }
    const now = Date.now();
    // the copy is new here: it isn't the imported task, so it doesn't carry where that came from
    const { repeat: _r, order: _o, importedFrom: _i, ...rest } = task;
    const copyId = uuid();
    await this.save<TaskEntity>({ ...rest, id: copyId, done: true, doneAt: now, repeatOf: task.id, createdAt: now, updatedAt: now });
    const due = nextDue(repeat, task.due, today);
    const checklist = readChecklist(task.checklist);
    // the next occurrence starts with its subtasks unchecked and out of My Day; the completed copy
    // keeps both as they were (so it shows as done in today's My Day)
    const { myDay: _m, snoozed: _s, ...next } = task;
    await this.save({ ...next, due, ...(checklist.length ? { checklist: resetChecklist(checklist) } : {}) });
    return { due, copyId };
  }

  // ---------- incoming data (sync and backups) ----------

  /**
   * Apply a record that is already encrypted with our key. Returns true if it replaced ours.
   * dirty = 1 queues it for upload (used for backups restored on this device).
   */
  async applyIncoming(rec: WireRecord, dirty: 0 | 1 = 0): Promise<boolean> {
    const key = this.getKey();
    const local = await db.records.get(rec.id);
    if (!isNewer(rec.updatedAt, local?.updatedAt)) {
      // Same version as ours: nothing left to push.
      if (local && local.dirty && local.updatedAt === rec.updatedAt && !dirty) {
        await db.records.update(rec.id, { dirty: 0 });
      }
      return false;
    }
    if (rec.deleted) {
      await db.records.put({ ...rec, data: '', dirty });
      const prev = this.entities.get(rec.id);
      this.entities.delete(rec.id);
      if (prev?.type === 'attachment') await db.blobs.delete(rec.id);
      return true;
    }
    let entity: Entity;
    try {
      entity = await decryptJson<Entity>(key, rec.data, rec.id);
    } catch {
      console.warn('Skipping record that does not decrypt with this vault key', rec.id);
      return false;
    }
    await db.records.put({ ...rec, dirty });
    this.entities.set(rec.id, entity);
    return true;
  }

  /** Merge a record that was decrypted with a different key (a backup from another vault). */
  async mergeForeign(id: string, updatedAt: number, entity: Entity | null): Promise<boolean> {
    const local = await db.records.get(id);
    if (!isNewer(updatedAt, local?.updatedAt)) return false;
    if (!entity) {
      await db.records.put({ id, updatedAt, deleted: true, data: '', dirty: 1 });
      this.entities.delete(id);
      return true;
    }
    const data = await encryptJson(this.getKey(), entity, id);
    await db.records.put({ id, updatedAt, deleted: false, data, dirty: 1 });
    this.entities.set(id, entity);
    return true;
  }

  /**
   * Two vaults merged into one (for example via restore or sync) can each bring an Inbox.
   * Keep the oldest and move everything from the others into it.
   */
  async dedupeInbox() {
    const inboxes = this.lists()
      .filter((l) => l.isInbox)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    if (inboxes.length < 2) return;
    const [keep, ...extra] = inboxes;
    for (const dup of extra) {
      for (const t of this.tasks().filter((t) => t.listId === dup.id)) {
        await this.save({ ...t, listId: keep.id });
      }
      await this.tombstone(dup.id);
    }
    this.emit();
    this.onLocalChange?.();
  }
}

export const store = new Store();

/** Re-render whenever the store changes. */
export function useStore(): Store {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return store;
}
