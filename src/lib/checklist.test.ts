import { describe, expect, it } from 'vitest';
import { addSubtask, moveSubtask, progress, readChecklist, removeSubtask, resetChecklist, updateSubtask } from './checklist';

const base = [
  { id: 'a', text: 'Passport', done: true },
  { id: 'b', text: 'Charger', done: false },
  { id: 'c', text: 'Sunscreen', done: false },
];

describe('checklist', () => {
  it('counts progress', () => {
    expect(progress(base)).toEqual({ done: 1, total: 3 });
    expect(progress([])).toEqual({ done: 0, total: 0 });
  });

  it('adds trimmed items and ignores blank ones', () => {
    expect(addSubtask(base, 'd', '  Hat ').at(-1)).toEqual({ id: 'd', text: 'Hat', done: false });
    expect(addSubtask(base, 'd', '   ')).toBe(base);
  });

  it('updates, removes and reorders without changing the original', () => {
    expect(updateSubtask(base, 'b', { done: true })[1].done).toBe(true);
    expect(updateSubtask(base, 'b', { text: 'Phone charger' })[1].text).toBe('Phone charger');
    expect(removeSubtask(base, 'a').map((s) => s.id)).toEqual(['b', 'c']);
    expect(moveSubtask(base, 'c', 'a').map((s) => s.id)).toEqual(['c', 'a', 'b']);
    expect(moveSubtask(base, 'a', 'c').map((s) => s.id)).toEqual(['b', 'c', 'a']);
    expect(moveSubtask(base, 'a', 'zzz')).toBe(base);
    expect(base[1]).toEqual({ id: 'b', text: 'Charger', done: false });
  });

  it('resets for the next occurrence of a repeating task', () => {
    expect(resetChecklist(base).every((s) => !s.done)).toBe(true);
  });

  it('reads stored checklists defensively', () => {
    expect(readChecklist(undefined)).toEqual([]);
    expect(readChecklist('nope')).toEqual([]);
    expect(
      readChecklist([{ id: 'a', text: 'ok', done: true }, { id: 'a', text: 'dup' }, { text: 'no id' }, null, { id: 'b', text: 'x'.repeat(900), done: 'yes' }]),
    ).toEqual([
      { id: 'a', text: 'ok', done: true },
      { id: 'b', text: 'x'.repeat(500), done: false },
    ]);
  });
});
