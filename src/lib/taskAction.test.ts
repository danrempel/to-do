import { describe, expect, it } from 'vitest';
import { actionFromMessage, actionFromSearch } from './taskAction';

describe('notification actions', () => {
  it('reads messages from the service worker', () => {
    expect(actionFromMessage({ type: 'task-action', action: 'done', task: 'a1' })).toEqual({ action: 'done', task: 'a1' });
    expect(actionFromMessage({ type: 'task-action', action: 'snooze', task: 'a1' })).toEqual({ action: 'snooze', task: 'a1' });
    expect(actionFromMessage({ type: 'task-action', action: 'delete', task: 'a1' })).toBeNull();
    expect(actionFromMessage({ type: 'open-task', task: 'a1' })).toBeNull();
    expect(actionFromMessage({ type: 'task-action', action: 'done' })).toBeNull();
    expect(actionFromMessage(null)).toBeNull();
    expect(actionFromMessage('done')).toBeNull();
  });

  it('reads the query string of a window opened by a button', () => {
    expect(actionFromSearch('?act=done&task=a1')).toEqual({ action: 'done', task: 'a1' });
    expect(actionFromSearch('?act=snooze&task=a%201')).toEqual({ action: 'snooze', task: 'a 1' });
    expect(actionFromSearch('?task=a1')).toBeNull();
    expect(actionFromSearch('?act=nope&task=a1')).toBeNull();
    expect(actionFromSearch('?act=done&task=')).toBeNull();
    expect(actionFromSearch('')).toBeNull();
  });
});
