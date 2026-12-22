import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { RecoveryKeyScreen, UnlockScreen, WelcomeScreen } from './components/Gate';
import { Sidebar, type View } from './components/Sidebar';
import { TaskList } from './components/TaskList';
import { SearchView } from './components/Search';
import { TaskDetail } from './components/TaskDetail';
import { DragArea } from './components/DragArea';
import { Settings } from './components/Settings';
import { getLocalVault, tryAutoUnlock } from './lib/vault';
import { initSync, startBackgroundSync } from './lib/sync';
import { startReminders } from './lib/notify';
import { startPush } from './lib/push';
import { startListShares } from './lib/listShare';
import { TrashView } from './components/Trash';
import { SharedView } from './components/SharedView';
import { StatsView } from './components/StatsView';
import { UndoToast } from './components/UndoToast';
import { RescheduleHost } from './components/Reschedule';
import { ShareSheet } from './components/ShareSheet';
import { clearShare, usePendingShare } from './lib/share';
import { downloadEncryptedBackup, getBackupFolder, lastBackupAt, runFolderBackup } from './lib/backup';
import { store, useStore } from './lib/store';
import { backStack, restoreNav, type NavState } from './lib/nav';
import { launchFromSearch, withoutLaunch } from './lib/launch';
import { FULL_SCREEN_DIALOGS, useBackToClose, useCoverBar, useMedia } from './components/ui';
import { accentVars, barColors, setScreenBarColor, useTheme, soundsFor, listColorsFor } from './lib/theme';
import { warmSounds } from './lib/sounds';
import { useListBarColor } from './components/ListBackdrop';
import { useDrawerSwipe } from './components/useDrawerSwipe';
import type { ListEntity } from './lib/types';

type Phase = 'loading' | 'welcome' | 'locked' | 'recovery' | 'ready';

let started = false;
function startServices() {
  if (started) return;
  started = true;
  startBackgroundSync();
  startReminders();
  startPush();
  startListShares();
  // empty the Trash of anything older than 30 days, now and a few times a day
  void store.purgeOldTrash();
  setInterval(() => void store.purgeOldTrash(), 6 * 3600_000);
}

export default function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      await initSync();
      if (!(await getLocalVault())) setPhase('welcome');
      else if (await tryAutoUnlock()) setPhase('ready');
      else setPhase('locked');
    })();
  }, []);

  if (phase === 'loading') return <div className="gate" />;
  if (phase === 'welcome')
    return (
      <WelcomeScreen
        onReady={(rk) => {
          if (rk) {
            setRecoveryKey(rk);
            setPhase('recovery');
          } else setPhase('ready');
        }}
      />
    );
  if (phase === 'recovery' && recoveryKey)
    return (
      <RecoveryKeyScreen
        recoveryKey={recoveryKey}
        onDone={() => {
          setRecoveryKey(null);
          setPhase('ready');
        }}
      />
    );
  if (phase === 'locked' || !store.unlocked) return <UnlockScreen onUnlocked={() => setPhase('ready')} />;
  return <Main onLocked={() => setPhase('locked')} />;
}

function Main({ onLocked }: { onLocked: () => void }) {
  useStore();
  // a deleted (trashed) list or task counts as gone when coming back to a saved place
  const get = (id: string) => store.live(id);
  // after a reload (e.g. pull-to-refresh), come back to the same list and task
  // an icon shortcut (launch.ts) picks the place instead: a view, or the Inbox ready to type in
  const [launch] = useState(() => launchFromSearch(location.search));
  const [initialNav] = useState((): NavState => {
    if (launch?.kind === 'view') return { view: launch.view, selected: null };
    const inbox = launch?.kind === 'new' ? store.inbox() : undefined;
    if (inbox) return { view: `list:${inbox.id}`, selected: null };
    return restoreNav(backStack().saved(), get);
  });
  const [view, setView] = useState<View>(initialNav.view);
  // New task focuses the quick add box once, on the first render (child effects run first)
  const [focusAdd, setFocusAdd] = useState(launch?.kind === 'new');
  useEffect(() => setFocusAdd(false), []);
  const [selected, setSelected] = useState<string | null>(initialNav.selected);
  const [drawer, setDrawer] = useState(false);
  const [settings, setSettings] = useState(false);
  // the search text lives only in memory (see nav.ts), so a reload opens search empty
  const [query, setQuery] = useState('');
  const shared = usePendingShare(); // something shared to the app, waiting to become a task
  // set once the startup place is recorded: recording it closes overlays, so the share sheet waits
  const [navReady, setNavReady] = useState(false);
  useBackToClose(drawer, () => setDrawer(false));

  // inside a list, its color becomes the accent (buttons, highlights, a soft tint at the top)
  const theme = useTheme();
  const list = view.startsWith('list:') ? (store.get(view.slice(5)) as ListEntity | undefined) : undefined;
  const listColors = listColorsFor(theme.scheme, theme.prefs);
  const listAccent = list && listColors ? accentVars(list.color, theme.scheme) : undefined;

  // the phone's status bar and the installed app's title bar match the top of the screen
  const barColor = useListBarColor(list, theme.scheme, listColors);
  useEffect(() => setScreenBarColor(barColor), [barColor]);
  const withSounds = soundsFor(theme.scheme, theme.prefs);
  useEffect(() => {
    if (withSounds) warmSounds();
  }, [withSounds]);
  useEffect(() => () => setScreenBarColor(null), []);
  const phone = useMedia(FULL_SCREEN_DIALOGS);
  useCoverBar(drawer && phone, barColors.sidebar); // the menu drawer only covers the screen on phones
  const drawerDragging = useDrawerSwipe(drawer, setDrawer, phone); // sliding it with a finger

  useEffect(startServices, []);

  // tapping a notification opens its task: in this window (a message from the service worker),
  // or in a new one through ?task=
  const openTask = useRef<(id: string) => void>(() => {});
  openTask.current = (id) => {
    if (store.live(id)?.type !== 'task') return;
    setSettings(false);
    setDrawer(false);
    selectTask(id);
  };
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'open-task' && typeof e.data.task === 'string') openTask.current(e.data.task);
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    const nav = backStack();
    const linked = new URLSearchParams(location.search).get('task');
    if (linked || launch) {
      const rest = new URLSearchParams(withoutLaunch(location.search));
      rest.delete('task');
      history.replaceState(history.state, '', location.pathname + (rest.size ? `?${rest}` : ''));
    }
    nav.replace(initialNav); // stores the checked place, dropping a deleted list or task
    setNavReady(true);
    // the back gesture: show the screen that was there before
    const stop = nav.onNav((saved) => {
      const n = restoreNav(saved, get);
      setView(n.view);
      setSelected(n.selected);
      if (n.view !== 'search') setQuery('');
    });
    if (linked) setTimeout(() => openTask.current(linked));
    return stop;
  }, []);

  const showView = (v: View, how: 'go' | 'replace' = 'go') => {
    setDrawer(false);
    if (v !== 'search') setQuery('');
    if (v === view && !selected) return;
    setView(v);
    setSelected(null);
    backStack()[how]({ view: v, selected: null });
  };
  /** Typing a search (or opening the empty search screen) shows the results as a view of its own. */
  const search = (q: string) => {
    setQuery(q);
    if (view === 'search') return;
    setDrawer(false);
    setView('search');
    setSelected(null);
    backStack().go({ view: 'search', selected: null });
  };

  // "/" or Ctrl+K: jump to search (the sidebar box, or the search screen on phones)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.matches('input, textarea, select') || t.isContentEditable);
      const ctrlK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      if (!(ctrlK || (e.key === '/' && !typing)) || document.querySelector('[role=dialog]')) return;
      e.preventDefault();
      const box = document.getElementById('sidebar-search') as HTMLInputElement | null;
      if (box && box.offsetParent !== null) {
        box.focus();
        box.select();
      } else search(query);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const selectTask = (id: string | null) => {
    setSelected(id);
    if (id) backStack().openTask({ view, selected: id });
    else backStack().closeTask({ view, selected: null });
  };

  return (
    <>
      <div className={`layout ${selected ? 'has-detail' : ''}`} style={listAccent as CSSProperties | undefined}>
        {/* tasks drag from the list onto the sidebar, so both share one drag area */}
        <DragArea>
          <Sidebar
            view={view}
            onView={(v) => showView(v)}
            query={query}
            onQuery={search}
            onSettings={() => {
              setSettings(true);
              setDrawer(false);
            }}
            open={drawer}
            dragging={drawerDragging}
            onClose={() => setDrawer(false)}
          />
          <div className="content">
            <BackupBanner onOpenSettings={() => setSettings(true)} />
            {view === 'trash' ? (
              <TrashView onMenu={() => setDrawer(true)} />
            ) : view === 'stats' ? (
              <StatsView onMenu={() => setDrawer(true)} onSelect={selectTask} />
            ) : view === 'shared' ? (
              <SharedView onMenu={() => setDrawer(true)} onView={(v) => showView(v)} />
            ) : view === 'search' ? (
              <SearchView
                query={query}
                onQuery={search}
                selectedId={selected}
                onSelect={selectTask}
                onBack={() => (history.length > 1 ? history.back() : showView('today', 'replace'))}
              />
            ) : (
              <TaskList
                view={view}
                selectedId={selected}
                onSelect={selectTask}
                onMenu={() => setDrawer(true)}
                onSearch={() => search('')}
                onListDeleted={() => showView('today', 'replace')}
                focusAdd={focusAdd}
              />
            )}
          </div>
          {selected && <TaskDetail taskId={selected} onClose={() => selectTask(null)} />}
        </DragArea>
      </div>
      {/* outside .layout, so Settings uses the app's theme rather than the current list's colors */}
      {settings && <Settings onClose={() => setSettings(false)} onLocked={onLocked} />}
      {navReady && (shared.share || shared.failed) && (
        <ShareSheet
          share={shared.share}
          failed={shared.failed}
          onDone={(id) => {
            clearShare();
            if (id) openTask.current(id);
          }}
        />
      )}
      <UndoToast />
      <RescheduleHost />
    </>
  );
}

const REMIND_AFTER_DAYS = 7;
let backupChecked = false;

/** Runs the scheduled folder backup, or nudges you when it has been a while since the last backup. */
function BackupBanner({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [state, setState] = useState<'none' | 'permission' | 'stale'>('none');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (backupChecked) return;
    backupChecked = true;
    void (async () => {
      const result = await runFolderBackup();
      if (result === 'needs-permission') return setState('permission');
      if (result === 'done' || result === 'not-due') return;
      const snoozed = Number(localStorage.getItem('todo-backup-snooze') ?? 0);
      if (Date.now() < snoozed) return;
      const last = await lastBackupAt();
      const hasData = store.tasks().length > 0;
      if (hasData && !(await getBackupFolder()) && (!last || Date.now() - last > REMIND_AFTER_DAYS * 86_400_000)) {
        setState('stale');
      }
    })();
  }, []);

  if (state === 'none') return null;
  if (state === 'permission')
    return (
      <div className="banner">
        <span>A scheduled backup is due. The browser needs your OK to write to the backup folder.</span>
        <button
          className="btn small primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await runFolderBackup({ interactive: true });
            setBusy(false);
            if (r === 'done' || r === 'not-due') setState('none');
          }}
        >
          Back up now
        </button>
      </div>
    );
  return (
    <div className="banner">
      <span>It's been a while since your last backup.</span>
      <button
        className="btn small primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await downloadEncryptedBackup();
          setBusy(false);
          setState('none');
        }}
      >
        Download backup
      </button>
      <button className="btn small" onClick={onOpenSettings}>
        Options
      </button>
      <button
        className="btn small"
        onClick={() => {
          localStorage.setItem('todo-backup-snooze', String(Date.now() + 86_400_000));
          setState('none');
        }}
      >
        Later
      </button>
    </div>
  );
}
