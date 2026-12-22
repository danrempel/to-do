import { describe, expect, it } from 'vitest';
import { DEFAULT_NAV, createBackStack, restoreNav, type HistoryLike, type NavState } from './nav';
import type { Entity } from './types';

const entities: Record<string, Partial<Entity>> = {
  L1: { id: 'L1', type: 'list' },
  T1: { id: 'T1', type: 'task' },
};
const get = (id: string) => entities[id] as Entity | undefined;

describe('restoreNav (keep your place across a reload)', () => {
  it('restores a list and an open task', () => {
    expect(restoreNav({ view: 'list:L1', selected: 'T1' }, get)).toEqual({ view: 'list:L1', selected: 'T1' });
  });

  it('restores the search view without any search text (that is never written to history)', () => {
    expect(restoreNav({ view: 'search', selected: 'T1', query: 'milk' }, get)).toEqual({ view: 'search', selected: 'T1' });
  });

  it('restores the fixed views', () => {
    for (const v of ['today', 'upcoming', 'important', 'all', 'completed', 'trash']) {
      expect(restoreNav({ view: v, selected: null }, get).view).toBe(v);
    }
  });

  it('falls back to Today when the list was deleted', () => {
    expect(restoreNav({ view: 'list:GONE', selected: null }, get)).toEqual(DEFAULT_NAV);
  });

  it("doesn't open a task that was deleted, or something that isn't a task", () => {
    expect(restoreNav({ view: 'list:L1', selected: 'GONE' }, get)).toEqual({ view: 'list:L1', selected: null });
    expect(restoreNav({ view: 'all', selected: 'L1' }, get)).toEqual({ view: 'all', selected: null });
  });

  it('ignores junk', () => {
    expect(restoreNav(null, get)).toEqual(DEFAULT_NAV);
    expect(restoreNav('nonsense', get)).toEqual(DEFAULT_NAV);
    expect(restoreNav({ view: 'settings', selected: 42 }, get)).toEqual(DEFAULT_NAV);
    expect(restoreNav({ view: 'list:T1' }, get)).toEqual(DEFAULT_NAV); // T1 is a task, not a list
  });
});

/**
 * A pretend browser history. Like the real one, go() takes effect later and then fires popstate,
 * so a pushState made in between would be lost if the back stack didn't wait for it.
 */
function fakeHistory(initial: unknown = null) {
  const entries: unknown[] = [initial];
  let index = 0;
  let onPop: () => void = () => {};
  const h: HistoryLike = {
    get state() {
      return entries[index];
    },
    pushState(d) {
      entries.splice(index + 1);
      entries.push(structuredClone(d));
      index++;
    },
    replaceState(d) {
      entries[index] = structuredClone(d);
    },
    go(n) {
      setTimeout(() => {
        index = Math.max(0, index + n);
        onPop();
      });
    },
  };
  const back = async () => {
    h.go(-1);
    await settle();
  };
  return {
    h,
    listen: (fn: () => void) => (onPop = fn),
    back,
    /** The views from the first entry to the current one, with "+" for overlays. */
    trail: () =>
      entries.slice(0, index + 1).map((e) => {
        const x = e as { nav: NavState; layer?: number } | null;
        return x ? `${x.nav.view}${x.nav.selected ? `/${x.nav.selected}` : ''}${'+'.repeat(x.layer ?? 0)}` : '-';
      }),
  };
}
const settle = () => new Promise((r) => setTimeout(r, 5));
const at = (view: NavState['view'], selected: string | null = null): NavState => ({ view, selected });

describe('back stack (Android back gesture)', () => {
  it('goes back through screens, then out of the app', async () => {
    const f = fakeHistory();
    const s = createBackStack(f.h, f.listen);
    const seen: unknown[] = [];
    s.onNav((n) => seen.push(n));
    s.replace(at('today'));
    s.go(at('list:L1'));
    s.openTask(at('list:L1', 'T1'));
    expect(f.trail()).toEqual(['today', 'list:L1', 'list:L1/T1']);
    await f.back();
    await f.back();
    expect(seen).toEqual([at('list:L1'), at('today')]);
    expect(f.trail()).toEqual(['today']); // the next Back leaves the app
  });

  it('closing a task with its button goes back instead of adding a step', async () => {
    const f = fakeHistory();
    const s = createBackStack(f.h, f.listen);
    s.replace(at('today'));
    s.openTask(at('today', 'T1'));
    s.openTask(at('today', 'T2')); // switching tasks doesn't add a step
    expect(f.trail()).toEqual(['today', 'today/T2']);
    s.closeTask(at('today'));
    await settle();
    expect(f.trail()).toEqual(['today']);
  });

  it('Back closes the top overlay and nothing else', async () => {
    const f = fakeHistory();
    const s = createBackStack(f.h, f.listen);
    const seen: unknown[] = [];
    s.onNav((n) => seen.push(n));
    s.replace(at('today'));
    const closed: string[] = [];
    const release = s.openLayer(() => closed.push('settings'));
    s.openLayer(() => closed.push('dialog'));
    expect(f.trail()).toEqual(['today', 'today+', 'today++']);
    await f.back();
    expect(closed).toEqual(['dialog']);
    release(); // Settings closed with its X button afterwards
    await settle();
    expect(f.trail()).toEqual(['today']);
    expect(seen).toEqual([]);
  });

  it('picking a list from the open menu replaces the menu step, even though going back is async', async () => {
    const f = fakeHistory();
    const s = createBackStack(f.h, f.listen);
    s.replace(at('today'));
    let drawerOpen = true;
    const release = s.openLayer(() => (drawerOpen = false));
    s.go(at('list:L1')); // closes the drawer, waits for the back, then adds the step
    release(); // React's cleanup when the drawer closes: already handled
    await settle();
    expect(drawerOpen).toBe(false);
    expect(f.trail()).toEqual(['today', 'list:L1']);
  });

  it('switching from the menu straight to Settings leaves one overlay step', async () => {
    const f = fakeHistory();
    const s = createBackStack(f.h, f.listen);
    s.replace(at('today'));
    const releaseDrawer = s.openLayer(() => {});
    s.openLayer(() => {}); // Settings opens...
    releaseDrawer(); // ...as the drawer closes
    await settle();
    expect(f.trail()).toEqual(['today', 'today+']);
  });

  it('survives React opening, closing and reopening an overlay at once (StrictMode)', async () => {
    const f = fakeHistory();
    const s = createBackStack(f.h, f.listen);
    s.replace(at('today'));
    s.openLayer(() => {})();
    const closed: string[] = [];
    s.openLayer(() => closed.push('x'));
    await settle();
    expect(f.trail()).toEqual(['today', 'today+']);
    await f.back();
    expect(closed).toEqual(['x']);
  });

  it('after a reload with an overlay open, steps back over its stale entry', async () => {
    const f = fakeHistory({ nav: at('list:L1'), layer: 1 });
    f.h.replaceState({ nav: at('list:L1') }, '');
    f.h.pushState({ nav: at('list:L1'), layer: 1 }, '');
    const s = createBackStack(f.h, f.listen);
    expect(s.saved()).toEqual(at('list:L1'));
    s.replace(at('list:L1'));
    await settle();
    expect(f.trail()).toEqual(['list:L1']);
  });
});
