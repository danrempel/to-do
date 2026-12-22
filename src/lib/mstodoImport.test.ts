import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { store } from './store';
import { db } from './db';
import { decryptBytes } from './crypto';
import { AttachmentsRefusedError, GraphError, TokenExpiredError, type GraphClient } from './msgraph';
import type { GraphList, GraphTask } from './mstodo';
import { attachmentsAllowed, readEverything, runImport } from './mstodoImport';
import type { TaskEntity } from './types';

let key: CryptoKey;

beforeEach(async () => {
  await db.records.clear();
  await db.blobs.clear();
  key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await store.open(key);
  await store.createList('Inbox', true);
});

const LISTS: GraphList[] = [
  { id: 'L-tasks', displayName: 'Tasks', wellknownListName: 'defaultList' },
  { id: 'L-home', displayName: 'Home', wellknownListName: 'none' },
  { id: 'L-flag', displayName: 'Flagged email', wellknownListName: 'flaggedEmails' },
];
const TASKS: Record<string, GraphTask[]> = {
  'L-tasks': [{ id: 't1', title: 'Call bank', status: 'notStarted', createdDateTime: '2026-01-01T00:00:00Z' }],
  'L-home': [
    { id: 't2', title: 'Fix tap', status: 'notStarted', importance: 'high', hasAttachments: true, createdDateTime: '2026-02-01T00:00:00Z' },
    { id: 't3', title: 'Old chore', status: 'completed', createdDateTime: '2025-01-01T00:00:00Z' },
  ],
  'L-flag': [{ id: 't4', title: 'Re: invoice', status: 'notStarted' }],
};

/** Stands in for Microsoft Graph. `failFiles` makes attachments fail like a refused request. */
function fakeClient(opts: { failFiles?: boolean; expireAfter?: number; refuseFiles?: boolean } = {}): GraphClient {
  let calls = 0;
  return {
    lists: async () => LISTS,
    tasks: async (listId: string) => structuredClone(TASKS[listId] ?? []),
    attachments: async () => {
      if (opts.expireAfter !== undefined && ++calls > opts.expireAfter) throw new TokenExpiredError();
      if (opts.failFiles) throw new GraphError(403, 'Forbidden');
      if (opts.refuseFiles) throw new AttachmentsRefusedError();
      return [new File([new TextEncoder().encode('quote: $120')], 'quote.txt', { type: 'text/plain' })];
    },
  } as unknown as GraphClient;
}

const tasksNamed = (title: string) => store.allTasks().filter((t) => t.title === title);

describe('Microsoft To Do import', () => {
  it('reads every list with counts', async () => {
    const found = await readEverything(fakeClient(), () => {});
    expect(found.map((f) => [f.list.displayName, f.open, f.completed, f.withFiles])).toEqual([
      ['Tasks', 1, 0, 0],
      ['Home', 1, 1, 1],
      ['Flagged email', 1, 0, 0],
    ]);
  });

  it('imports the chosen lists: Tasks into the Inbox, others as new lists, with encrypted attachments', async () => {
    const found = (await readEverything(fakeClient(), () => {})).filter((f) => f.list.id !== 'L-flag');
    const result = await runImport(fakeClient(), found, false, () => {});
    expect(result).toMatchObject({ lists: 1, tasks: 2, files: 1, skipped: 0, problems: [] });

    const inbox = store.inbox()!;
    const home = store.lists().find((l) => l.name === 'Home')!;
    expect(home.importedFrom).toBe('mstodo:L-home');
    expect(tasksNamed('Call bank')[0].listId).toBe(inbox.id);
    const tap = tasksNamed('Fix tap')[0];
    expect(tap).toMatchObject({ listId: home.id, important: true, importedFrom: 'mstodo:t2' });
    expect(tasksNamed('Old chore')).toHaveLength(0); // completed tasks weren't asked for
    expect(tasksNamed('Re: invoice')).toHaveLength(0); // list not chosen

    const [att] = store.attachmentsFor(tap.id);
    expect(att.name).toBe('quote.txt');
    const blob = await db.blobs.get(att.id);
    expect(new TextDecoder().decode(blob!.data)).not.toContain('quote');
    expect(new TextDecoder().decode(await decryptBytes(key, blob!.data, att.id))).toBe('quote: $120');
  });

  it('running it again skips what is already here and reuses the list', async () => {
    const found = await readEverything(fakeClient(), () => {});
    await runImport(fakeClient(), found, false, () => {});
    const again = await readEverything(fakeClient(), () => {});
    expect(again.find((f) => f.list.id === 'L-home')!.already).toBe(1);

    const result = await runImport(fakeClient(), again, true, () => {});
    expect(result).toMatchObject({ lists: 0, tasks: 1, skipped: 3 }); // only the completed chore is new
    expect(tasksNamed('Fix tap')).toHaveLength(1);
    expect(tasksNamed('Old chore')[0]).toMatchObject({ done: true });
    expect(store.lists().filter((l) => l.name === 'Home')).toHaveLength(1);
  });

  it('a task trashed after importing stays deleted', async () => {
    const found = await readEverything(fakeClient(), () => {});
    await runImport(fakeClient(), found, false, () => {});
    await store.trashTask(tasksNamed('Call bank')[0].id);
    const result = await runImport(fakeClient(), await readEverything(fakeClient(), () => {}), false, () => {});
    expect(result.tasks).toBe(0);
    expect(store.tasks().filter((t) => t.title === 'Call bank')).toHaveLength(0);
  });

  it('attachments Microsoft refuses are reported, and the task is still imported', async () => {
    const found = await readEverything(fakeClient(), () => {});
    const result = await runImport(fakeClient({ failFiles: true }), found, false, () => {});
    expect(result.problems).toEqual([`"Fix tap": the attachments couldn't be read (Forbidden)`]);
    expect(tasksNamed('Fix tap')[0].importedFrom).toBe('mstodo:t2');
  });

  it('an expired sign-in stops the import without leaving a half-done task; the next run brings it in whole', async () => {
    const found = await readEverything(fakeClient(), () => {});
    await expect(runImport(fakeClient({ expireAfter: 0 }), found, false, () => {})).rejects.toBeInstanceOf(TokenExpiredError);
    expect(tasksNamed('Call bank')).toHaveLength(1); // imported before the sign-in expired
    expect(tasksNamed('Fix tap')).toHaveLength(0);
    const result = await runImport(fakeClient(), await readEverything(fakeClient(), () => {}), false, () => {});
    // Fix tap again, plus the flagged email (this test imports every list); Home isn't made twice
    expect(result).toMatchObject({ tasks: 2, files: 1, skipped: 1 });
    expect(store.lists().filter((l) => l.name === 'Home')).toHaveLength(1);
    const [tap] = tasksNamed('Fix tap') as TaskEntity[];
    expect(tap.importedFrom).toBe('mstodo:t2');
    expect(store.attachmentsFor(tap.id)).toHaveLength(1);
  });

  it('checks up front whether Microsoft shares attachments with this sign-in', async () => {
    const found = await readEverything(fakeClient(), () => {});
    expect(await attachmentsAllowed(fakeClient(), found)).toBe(true);
    expect(await attachmentsAllowed(fakeClient({ refuseFiles: true }), found)).toBe(false);
    await expect(attachmentsAllowed(fakeClient({ expireAfter: 0 }), found)).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it('refused attachments stop the import cleanly, rather than leaving half-done tasks', async () => {
    const found = await readEverything(fakeClient(), () => {});
    await expect(runImport(fakeClient({ refuseFiles: true }), found, false, () => {})).rejects.toBeInstanceOf(AttachmentsRefusedError);
    expect(tasksNamed('Fix tap')).toHaveLength(0);
  });

  it('importing without attachments notes it on the tasks that had them', async () => {
    const found = await readEverything(fakeClient(), () => {});
    const result = await runImport(fakeClient({ refuseFiles: true }), found, false, () => {}, { skipFiles: true });
    expect(result).toMatchObject({ tasks: 3, files: 0, problems: [] });
    const [tap] = tasksNamed('Fix tap');
    expect(tap.notes).toBe('This task had attachments in Microsoft To Do that were not copied.');
    expect(store.attachmentsFor(tap.id)).toHaveLength(0);
    expect(tasksNamed('Call bank')[0].notes).toBe('');
  });
});
