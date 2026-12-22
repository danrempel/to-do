import { describe, expect, it } from 'vitest';
import { isNote, isNotesList, withoutNotes } from './notes';

describe('notes lists', () => {
  it('a list is a notes list when marked, never the Inbox', () => {
    expect(isNotesList({ notes: true })).toBe(true);
    expect(isNotesList({})).toBe(false); // older lists don't have the field
    expect(isNotesList({ notes: true, isInbox: true })).toBe(false);
    expect(isNotesList(undefined)).toBe(false);
  });

  it('only open items in a notes list are notes', () => {
    expect(isNote({ done: false }, { notes: true })).toBe(true);
    expect(isNote({ done: true }, { notes: true })).toBe(false); // done before: can be reopened
    expect(isNote({ done: false }, {})).toBe(false);
  });

  it('leaves notes out of the to-do views', () => {
    const lists = [{ id: 'inbox', isInbox: true }, { id: 'ref', notes: true }, { id: 'work' }];
    const tasks = [{ listId: 'inbox' }, { listId: 'ref' }, { listId: 'work' }, { listId: 'gone' }];
    expect(withoutNotes(tasks, lists).map((t) => t.listId)).toEqual(['inbox', 'work', 'gone']);
  });
});
