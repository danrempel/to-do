/**
 * Where you are in the app (the view and the open task), kept in the browser's history so that:
 * - Android's back gesture (and the browser's Back button) returns to the previous screen and
 *   closes overlays such as the menu drawer, Settings or the photo viewer, instead of leaving
 *   the app;
 * - a reload, such as pull-to-refresh, comes back to the same place, because the browser keeps
 *   each history entry's state across reloads. A fresh launch has a new history and starts on
 *   Today.
 * History entries hold only ids, never content.
 */
import type { Entity } from './types';

export type View = 'myday' | 'today' | 'upcoming' | 'important' | 'all' | 'completed' | 'stats' | 'shared' | 'trash' | 'search' | `list:${string}`;

export interface NavState {
  view: View;
  selected: string | null;
}

// The search view's text is kept in memory only: the browser saves history state to disk
// unencrypted, and search words are as private as the tasks they find.
const FIXED_VIEWS = ['myday', 'today', 'upcoming', 'important', 'all', 'completed', 'stats', 'shared', 'trash', 'search'];
export const DEFAULT_NAV: NavState = { view: 'today', selected: null };

/**
 * Turn saved data back into a place in the app, dropping anything that no longer exists
 * (a deleted list falls back to Today, a deleted task just isn't opened).
 */
export function restoreNav(saved: unknown, get: (id: string) => Entity | undefined): NavState {
  if (!saved || typeof saved !== 'object') return DEFAULT_NAV;
  const { view, selected } = saved as { view?: unknown; selected?: unknown };

  let v: View = 'today';
  if (typeof view === 'string') {
    if (FIXED_VIEWS.includes(view)) v = view as View;
    else if (view.startsWith('list:') && get(view.slice(5))?.type === 'list') v = view as View;
  }
  const s = typeof selected === 'string' && get(selected)?.type === 'task' ? selected : null;
  return { view: v, selected: s };
}

/** The parts of `window.history` this uses, so tests can supply a fake. */
export interface HistoryLike {
  readonly state: unknown;
  pushState(data: unknown, unused: string): void;
  replaceState(data: unknown, unused: string): void;
  go(delta: number): void;
}

interface Entry {
  nav: NavState;
  /** How many overlays are stacked on top of the screen in this entry (0 or missing for none). */
  layer?: number;
  /** This entry was added by opening a task, so closing the task can simply go back. */
  opened?: boolean;
}

/**
 * Keeps history entries in step with the app. Screens (`go`, `openTask`, ...) and overlays
 * (`openLayer`) each get an entry. The awkward part is that `history.go()` is asynchronous: a
 * pushState made before the resulting popstate arrives would be undone by it. So while a
 * go-back is in flight, later history changes wait in a queue and run once it has landed.
 */
export function createBackStack(h: HistoryLike, listen: (onPop: () => void) => void) {
  const layers: { close: () => void; done: boolean }[] = [];
  const queue: (() => void)[] = [];
  let pending = 0; // popstates we caused and are still waiting for
  let onNav: ((nav: unknown) => void) | null = null;

  const entry = (): Entry | null => {
    const s = h.state as Entry | null;
    return s && typeof s === 'object' && 'nav' in s ? s : null;
  };
  const run = (op: () => void) => (pending ? queue.push(op) : op());
  const goBack = (n: number) => {
    pending++;
    h.go(-n);
  };

  listen(() => {
    if (pending) {
      pending--;
      while (!pending && queue.length) queue.shift()!();
      return;
    }
    // the user went back: close the top overlay, or show the previous screen
    const top = layers.pop();
    if (top) {
      top.done = true;
      top.close();
    } else onNav?.(entry()?.nav);
  });

  // After a reload with an overlay open, its entries remain but the overlay is gone, so step
  // back over them; otherwise the first Back press would seem to do nothing.
  const stale = entry()?.layer;
  if (stale) goBack(stale);

  /** Moving to another screen dismisses any open overlays first. */
  function closeLayers() {
    if (!layers.length) return;
    const all = layers.splice(0);
    for (const l of all) l.done = true;
    run(() => goBack(all.length));
    for (const l of all.reverse()) l.close();
  }
  const write = (mode: 'push' | 'replace', e: Entry) =>
    mode === 'push' ? h.pushState(e, '') : h.replaceState(e, '');

  return {
    /** The saved place for the current entry, to restore after a reload (validate with restoreNav). */
    saved: (): unknown => entry()?.nav,

    /** Called when the user goes back to an earlier screen. Returns an unsubscribe function. */
    onNav(fn: (nav: unknown) => void) {
      onNav = fn;
      return () => {
        if (onNav === fn) onNav = null;
      };
    },

    /** Record the place shown now in the current entry, without adding a step. */
    replace(nav: NavState) {
      closeLayers();
      run(() => write('replace', { nav, opened: entry()?.opened }));
    },

    /** Move to another screen, as a new step that Back undoes. */
    go(nav: NavState) {
      closeLayers();
      run(() => write('push', { nav }));
    },

    /** Open a task. Switching straight from one task to another doesn't add a step, so Back closes it. */
    openTask(nav: NavState) {
      closeLayers();
      run(() => (entry()?.opened ? write('replace', { nav, opened: true }) : write('push', { nav, opened: true })));
    },

    /** Close the open task, by going back when opening it added the step. */
    closeTask(nav: NavState) {
      closeLayers();
      run(() => (entry()?.opened ? goBack(1) : write('replace', { nav })));
    },

    /**
     * Show an overlay that Back should close. `close` is called when the user goes back. Call the
     * returned function when the overlay closes some other way (its X button, Escape, unmount).
     */
    openLayer(close: () => void): () => void {
      const layer = { close, done: false };
      layers.push(layer);
      run(() => {
        const e = entry();
        write('push', { nav: e?.nav ?? DEFAULT_NAV, opened: e?.opened, layer: (e?.layer ?? 0) + 1 });
      });
      return () => {
        if (layer.done) return;
        layer.done = true;
        layers.splice(layers.indexOf(layer), 1);
        run(() => goBack(1));
      };
    },
  };
}

export type BackStack = ReturnType<typeof createBackStack>;

let instance: BackStack | null = null;
/** The app's single back stack, bound to the real browser history. */
export function backStack(): BackStack {
  instance ??= createBackStack(window.history, (fn) => window.addEventListener('popstate', fn));
  return instance;
}
