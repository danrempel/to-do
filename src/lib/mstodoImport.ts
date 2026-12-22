/**
 * Running the Microsoft To Do import: read everything (msgraph.ts), show what was found, then
 * save the chosen lists as encrypted lists and tasks here. Safe to run again: lists and tasks
 * that were imported before (`importedFrom`) are skipped, so an interrupted import picks up
 * where it stopped.
 */
import { attachFile } from './attachments';
import { uuid } from './crypto';
import { AttachmentsRefusedError, type GraphClient } from './msgraph';
import { importKey, taskFrom, type GraphList, type GraphTask } from './mstodo';
import { store } from './store';
import type { ListEntity, TaskEntity } from './types';

export interface FoundList {
  list: GraphList;
  tasks: GraphTask[];
  open: number;
  completed: number;
  withFiles: number;
  /** Tasks imported before (skipped). */
  already: number;
}

/** Everything in Microsoft To Do, read into memory (nothing is stored until the import runs). */
export async function readEverything(client: GraphClient, onList: (name: string, i: number, n: number) => void): Promise<FoundList[]> {
  const lists = await client.lists();
  const imported = importedTaskKeys();
  const found: FoundList[] = [];
  for (const [i, list] of lists.entries()) {
    onList(list.displayName, i, lists.length);
    const tasks = await client.tasks(list.id);
    found.push({
      list,
      tasks,
      open: tasks.filter((t) => t.status !== 'completed').length,
      completed: tasks.filter((t) => t.status === 'completed').length,
      withFiles: tasks.filter((t) => t.hasAttachments).length,
      already: tasks.filter((t) => imported.has(importKey(t.id))).length,
    });
  }
  return found;
}

/**
 * Whether Microsoft hands over attachments with this sign-in, tried on one task that has some.
 * Checked before importing, so a refusal is explained up front rather than halfway through.
 */
export async function attachmentsAllowed(client: GraphClient, found: FoundList[]): Promise<boolean> {
  for (const { list, tasks } of found) {
    const t = tasks.find((t) => t.hasAttachments);
    if (!t) continue;
    try {
      await client.attachments(list.id, t.id);
    } catch (e) {
      if (e instanceof AttachmentsRefusedError) return false;
      if (e instanceof Error && e.name !== 'GraphError') throw e;
    }
    return true;
  }
  return true;
}

/** Tasks imported before, including ones since moved to the Trash (those stay deleted). */
function importedTaskKeys(): Set<string> {
  return new Set(store.allTasks().flatMap((t) => (t.importedFrom ? [t.importedFrom] : [])));
}

export interface ImportProgress {
  done: number;
  total: number;
  files: number;
  current: string;
}

export interface ImportResult {
  lists: number;
  tasks: number;
  files: number;
  skipped: number;
  problems: string[];
}

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
const wanted = (t: GraphTask, includeCompleted: boolean) => includeCompleted || t.status !== 'completed';

export function countToImport(found: FoundList[], includeCompleted: boolean): number {
  const imported = importedTaskKeys();
  return found.reduce((n, f) => n + f.tasks.filter((t) => wanted(t, includeCompleted) && !imported.has(importKey(t.id))).length, 0);
}

export async function runImport(
  client: GraphClient,
  found: FoundList[],
  includeCompleted: boolean,
  onProgress: (p: ImportProgress) => void,
  /** Leave attachments behind (when Microsoft refuses them), with a note on each such task. */
  { skipFiles = false } = {},
): Promise<ImportResult> {
  const imported = importedTaskKeys();
  const result: ImportResult = { lists: 0, tasks: 0, files: 0, skipped: 0, problems: [] };
  const total = countToImport(found, includeCompleted);
  const progress = (current: string) => onProgress({ done: result.tasks, total, files: result.files, current });

  for (const { list, tasks } of found) {
    const todo = tasks.filter((t) => wanted(t, includeCompleted));
    const fresh = todo.filter((t) => !imported.has(importKey(t.id)));
    result.skipped += todo.length - fresh.length;
    if (!fresh.length) continue;
    const target = await targetList(list, result);

    // oldest first, so tasks that tie on sorting keep To Do's order of creation
    fresh.sort((a, b) => (a.createdDateTime ?? '').localeCompare(b.createdDateTime ?? ''));
    for (const t of fresh) {
      const fields = taskFrom(t, uuid);
      if (skipFiles && t.hasAttachments) {
        fields.notes = [fields.notes, 'This task had attachments in Microsoft To Do that were not copied.'].filter(Boolean).join('\n\n');
      }
      progress(fields.title);
      // saved without its origin until its files are in: if the import stops in between, running
      // it again imports the task once more rather than leaving it without its files
      const { importedFrom, ...rest } = fields;
      const task = await store.createTask({ ...rest, listId: target.id });
      if (t.hasAttachments && !skipFiles) {
        let files: File[] = [];
        try {
          files = await client.attachments(list.id, t.id);
        } catch (e) {
          if (e instanceof Error && e.name !== 'GraphError') {
            // sign-in expired, offline or cancelled: take the half-done task back out, so running
            // the import again brings it in whole rather than as a duplicate
            await store.purgeTask(task.id);
            throw e;
          }
          result.problems.push(`"${fields.title}": the attachments couldn't be read (${errorMessage(e)})`);
        }
        for (const f of files) {
          try {
            await attachFile(task.id, f, { keepOriginal: true });
            result.files++;
            progress(fields.title);
          } catch (e) {
            result.problems.push(`"${fields.title}": ${errorMessage(e)}`);
          }
        }
      }
      await store.save<TaskEntity>({ ...(store.get(task.id) as TaskEntity), importedFrom });
      imported.add(importedFrom!);
      result.tasks++;
    }
  }
  progress('');
  return result;
}

/** Where a To Do list's tasks go: "Tasks" into the Inbox, others into a list of the same name. */
async function targetList(list: GraphList, result: ImportResult): Promise<ListEntity> {
  if (list.wellknownListName === 'defaultList') return store.inbox()!;
  const key = importKey(list.id);
  const existing = store.lists().find((l) => l.importedFrom === key);
  if (existing) return existing;
  const created = await store.createList(list.displayName.trim() || 'Imported');
  result.lists++;
  return store.save<ListEntity>({ ...(store.get(created.id) as ListEntity), importedFrom: key });
}
