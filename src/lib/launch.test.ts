import { describe, expect, it } from 'vitest';
import { launchFromSearch, withoutLaunch } from './launch';

describe('launchFromSearch', () => {
  it('reads the shortcut views', () => {
    expect(launchFromSearch('?view=today')).toEqual({ kind: 'view', view: 'today' });
    expect(launchFromSearch('?view=myday')).toEqual({ kind: 'view', view: 'myday' });
  });

  it('reads New task', () => {
    expect(launchFromSearch('?new=1')).toEqual({ kind: 'new' });
    expect(launchFromSearch('?new')).toEqual({ kind: 'new' });
  });

  it('ignores anything else', () => {
    expect(launchFromSearch('')).toBeNull();
    expect(launchFromSearch('?task=abc')).toBeNull();
    expect(launchFromSearch('?view=trash')).toBeNull();
    expect(launchFromSearch('?view=list:abc')).toBeNull();
    expect(launchFromSearch('?view=search')).toBeNull();
  });
});

describe('withoutLaunch', () => {
  it('keeps other parameters', () => {
    expect(withoutLaunch('?view=today')).toBe('');
    expect(withoutLaunch('?new=1&task=abc')).toBe('?task=abc');
    expect(withoutLaunch('')).toBe('');
  });
});
