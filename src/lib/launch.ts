/**
 * Where the app opens when launched from one of its icon shortcuts (pure, tested). Long-pressing
 * the installed app's icon on Android, or right-clicking it in the Windows taskbar or Start menu,
 * lists the manifest's `shortcuts` (vite.config.ts), which open /?view=<view> or /?new=1.
 * App.tsx reads them once unlocked, opens the place and clears the address.
 */
import type { View } from './nav';

export type Launch = { kind: 'view'; view: View } | { kind: 'new' };

// Views a shortcut may open: only the fixed ones, never a list id from outside the app
const SHORTCUT_VIEWS: readonly View[] = ['myday', 'today', 'upcoming', 'important', 'all'];
const PARAMS = ['view', 'new'];

/** The page's query string, or null when it isn't a shortcut launch. */
export function launchFromSearch(search: string): Launch | null {
  const p = new URLSearchParams(search);
  if (p.has('new')) return { kind: 'new' };
  const view = p.get('view');
  return SHORTCUT_VIEWS.includes(view as View) ? { kind: 'view', view: view as View } : null;
}

/** The query string with the shortcut's parameters taken out (with its "?", or empty). */
export function withoutLaunch(search: string): string {
  const p = new URLSearchParams(search);
  for (const k of PARAMS) p.delete(k);
  const rest = p.toString();
  return rest ? `?${rest}` : '';
}
