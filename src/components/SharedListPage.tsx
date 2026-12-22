import { useEffect, useState, type CSSProperties } from 'react';
import { Icon } from './ui';
import { ListIcon } from './ListIcon';
import { accentVars, useTheme } from '../lib/theme';
import { dueState, formatDue } from '../lib/dates';
import { describeRepeat, readRepeat } from '../lib/repeat';
import { decryptSharedList, shareFromHash, type SharedList } from '../lib/sharedList';

type Loaded = { list: SharedList } | { error: string } | null;

/**
 * The page a share link opens (/shared#<id>.<key>): a read-only copy of one list. It runs without
 * a vault and stores nothing: the copy is fetched, decrypted with the key from the link, and kept
 * in memory only.
 */
export function SharedListPage() {
  const [share] = useState(() => shareFromHash(location.hash));
  const [loaded, setLoaded] = useState<Loaded>(share ? null : { error: "This link isn't complete. Ask for it again." });
  const { scheme } = useTheme();

  useEffect(() => {
    if (!share) return;
    let stop = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/share/${share.id}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`The server answered ${res.status}. Try again later.`);
        const { data } = (await res.json()) as { data: string | null };
        if (!data) throw new Error('This link has been turned off.');
        const list = await decryptSharedList(share, data).catch(() => {
          throw new Error("This link isn't complete, or the list was changed in a way it can't read. Ask for it again.");
        });
        if (!stop) setLoaded({ list });
      } catch (e) {
        // keep showing the copy already here if a later refresh fails, unless the link was turned off
        const message = e instanceof Error ? e.message : String(e);
        if (!stop) setLoaded((prev) => (prev && 'list' in prev && !message.includes('turned off') ? prev : { error: message }));
      }
    };
    void load();
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(() => document.visibilityState === 'visible' && void load(), 60_000);
    return () => {
      stop = true;
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [share]);

  const list = loaded && 'list' in loaded ? loaded.list : null;
  useEffect(() => {
    document.title = list ? `${list.name} · Todo` : 'Shared list · Todo';
  }, [list]);

  return (
    <div className="shared-page" style={list ? (accentVars(list.color, scheme) as CSSProperties) : undefined}>
      {!loaded && <p className="muted">Opening the list…</p>}
      {loaded && 'error' in loaded && (
        <div className="shared-error">
          <h1>Shared list</h1>
          <p>{loaded.error}</p>
        </div>
      )}
      {list && (
        <>
          <header className="shared-header">
            <ListIcon list={{ icon: list.icon, color: list.color }} size={24} />
            <h1>{list.name}</h1>
          </header>
          {list.tasks.length === 0 ? (
            <p className="muted">Nothing here right now.</p>
          ) : (
            <ul className="task-list shared-tasks">
              {list.tasks.map((t, i) => {
                const due = { due: t.due ?? null, dueTime: t.dueTime ?? null };
                const state = t.due && !list.notes ? dueState({ ...due, done: false }) : null;
                const repeat = readRepeat(t.repeat);
                const subtasks = t.checklist ?? [];
                return (
                  <li key={i} className="task-row shared-row">
                    <span className={list.notes ? 'note-mark' : 'shared-mark'} aria-hidden="true">
                      {list.notes && <Icon name="notes" size={16} />}
                    </span>
                    <div className="task-main">
                      <span className="task-title">{t.title || 'Untitled'}</span>
                      {(t.due || repeat || t.important) && (
                        <span className="task-meta">
                          {t.due && <span className={`due ${state ?? ''}`}>{formatDue(due)}</span>}
                          {repeat && (
                            <span className="repeat-icon" title={describeRepeat(repeat)}>
                              <Icon name="repeat" size={14} />
                              {describeRepeat(repeat)}
                            </span>
                          )}
                          {t.important && (
                            <span className="shared-flag">
                              <Icon name="flag" size={14} />
                              Important
                            </span>
                          )}
                        </span>
                      )}
                      {t.notes && <p className="shared-notes">{t.notes}</p>}
                      {subtasks.length > 0 && (
                        <ul className="shared-subtasks">
                          {subtasks.map((c, j) => (
                            <li key={j} className={c.done ? 'done' : ''}>
                              <span className="shared-box" aria-label={c.done ? 'Done' : 'Not done'}>
                                {c.done && <Icon name="check" size={10} />}
                              </span>
                              {c.text}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <footer className="shared-footer muted small">
            <Icon name="lock" size={14} /> A read-only copy, shared from Todo and updated {new Date(list.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}. It's
            encrypted end to end: the key is in this link, so keep the link private.
          </footer>
        </>
      )}
    </div>
  );
}
