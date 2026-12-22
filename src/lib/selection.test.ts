import { describe, expect, it } from 'vitest';
import { pickedInOrder, pickRange, togglePick } from './selection';

const shown = ['a', 'b', 'c', 'd', 'e'];
const set = (...ids: string[]) => new Set(ids);

describe('selection', () => {
  it('toggles one task', () => {
    expect([...togglePick(set(), 'b')]).toEqual(['b']);
    expect([...togglePick(set('b', 'c'), 'b')]).toEqual(['c']);
  });
  it('picks a range either way, keeping what was picked', () => {
    expect(pickedInOrder(pickRange(set('a'), shown, 'b', 'd'), shown)).toEqual(['a', 'b', 'c', 'd']);
    expect(pickedInOrder(pickRange(set(), shown, 'e', 'c'), shown)).toEqual(['c', 'd', 'e']);
  });
  it('picks just the one without an anchor still shown', () => {
    expect([...pickRange(set(), shown, null, 'c')]).toEqual(['c']);
    expect([...pickRange(set(), shown, 'gone', 'c')]).toEqual(['c']);
    expect([...pickRange(set('a'), shown, 'a', 'gone')]).toEqual(['a']);
  });
  it('lists picked tasks in shown order, dropping ones no longer shown', () => {
    expect(pickedInOrder(set('d', 'a', 'zzz'), shown)).toEqual(['a', 'd']);
  });
});
