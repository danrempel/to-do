import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ErrorText, errorMessage, Modal } from './ui';
import { RecoveryKeyPanel } from './Gate';
import { useSyncStatus } from './Sidebar';
import {
  applySyncConfigIfChanged,
  getSyncConfig,
  pushVault,
  reconcileVault,
  saveSyncConfig,
  signIn,
  signOut,
  signUp,
  syncNow,
} from '../lib/sync';
import {
  chooseBackupFolder,
  clearBackupFolder,
  downloadEncryptedBackup,
  downloadPlainExport,
  folderBackupSupported,
  getBackupFolder,
  getBackupSettings,
  importBackup,
  lastBackupAt,
  readBackupFile,
  runFolderBackup,
  saveBackupSettings,
  type BackupSettings,
} from '../lib/backup';
import { adoptVault, changePassphrase, lock, newRecoveryKey } from '../lib/vault';
import { enableNotifications, notificationPermission } from '../lib/notify';
import { newServerKey, pushServerKey, pushSupported, sendTestPush, turnOffPush, turnOnPush, usePushStatus } from '../lib/push';
import type { SecretKind, Vault } from '../lib/crypto';
import { attachmentUsage, forgetBackgrounds, formatBytes } from '../lib/attachments';
import { BACKGROUND_PRESETS, DEFAULT_ACCENT, SCHEMES, THEMES, setThemePrefs, useTheme, windowStyleFor, type Scheme, type ThemeMode } from '../lib/theme';

const WITH_SOUNDS = SCHEMES.filter((s) => THEMES[s].style?.sounds);
import { ColorPicker } from './ColorPicker';
import { MsTodoImport } from './MsTodoImport';
import { showQuote } from './DailyQuote';
import { playSound } from '../lib/sounds';
import { CelebrationPreview } from './Celebration';
import { CELEBRATIONS, CELEBRATION_NAMES, type Celebration } from '../lib/celebrate';
import { useStore } from '../lib/store';
import { APP_BUILT, APP_COMMIT, APP_VERSION, versionText } from '../lib/version';

type Tab = 'appearance' | 'sync' | 'backup' | 'security' | 'reminders';

export function Settings({ onClose, onLocked }: { onClose: () => void; onLocked: () => void }) {
  const [tab, setTab] = useState<Tab>('backup');
  return (
    <Modal title="Settings" onClose={onClose} wide>
      <div className="tabs" role="tablist">
        {(
          [
            ['backup', 'Backups'],
            ['sync', 'Sync'],
            ['security', 'Security'],
            ['reminders', 'Reminders'],
            ['appearance', 'Appearance'],
          ] as const
        ).map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'sync' && <SyncSettings />}
      {tab === 'backup' && <BackupSettingsPanel />}
      {tab === 'security' && <SecuritySettings onLocked={onLocked} />}
      {tab === 'reminders' && <ReminderSettings />}
      {tab === 'appearance' && <AppearanceSettings />}
      <p className="app-version">{versionText(APP_VERSION, APP_COMMIT, APP_BUILT)}</p>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  async function run(fn: () => Promise<string | void>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const msg = await fn();
      if (msg) setMessage(msg);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  /** Show a message that came from somewhere else (for example a child form that has closed). */
  const show = (msg: string) => {
    setError(null);
    setMessage(msg);
  };
  return { busy, error, message, run, show };
}

const FREE_STORAGE_BYTES = 1024 * 1024 * 1024; // Supabase free plan: 1 GB of file storage

function StorageUsage() {
  useStore();
  const { count, bytes } = attachmentUsage();
  const pct = Math.min(100, (bytes / FREE_STORAGE_BYTES) * 100);
  return (
    <div className="usage">
      <div className="usage-label">
        <span>
          Attachments: <strong>{formatBytes(bytes)}</strong> in {count} file{count === 1 ? '' : 's'}
        </span>
        <span className="muted">{pct < 0.1 && bytes > 0 ? '<0.1' : pct.toFixed(1)}% of Supabase free 1 GB</span>
      </div>
      <div className="usage-bar">
        <div style={{ width: `${pct}%` }} className={pct > 80 ? 'high' : ''} />
      </div>
    </div>
  );
}

// ---------- sync ----------

function SyncSettings() {
  const st = useSyncStatus();
  const [url, setUrl] = useState('');
  const [anonKey, setAnonKey] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mismatch, setMismatch] = useState<Vault | null>(null);
  const a = useAction();

  useEffect(() => {
    void getSyncConfig().then((c) => {
      setUrl(c?.url ?? '');
      setAnonKey(c?.anonKey ?? '');
    });
  }, []);

  async function afterSignIn(): Promise<string> {
    const r = await reconcileVault();
    if (r !== 'ok') {
      setMismatch(r.mismatch);
      return 'This account already holds data from another device. Unlock it below to merge.';
    }
    await syncNow();
    return 'Signed in. Sync is on.';
  }

  const saveServer = (e: FormEvent) => {
    e.preventDefault();
    void a.run(async () => {
      const result = await saveSyncConfig(url && anonKey ? { url, anonKey } : null);
      return {
        unchanged: 'No changes to save.',
        saved: 'Saved. Now sign in or create your account.',
        'saved-signed-out': 'Saved. You were signed out because the project changed. Sign in again above.',
        cleared: 'Sync turned off.',
      }[result];
    });
  };

  /** Sign in / Create account use the project details in the form, saving them first if needed. */
  async function withFormConfig<T>(fn: () => Promise<T>): Promise<T> {
    if (!url.trim() || !anonKey.trim()) throw new Error('Enter your Supabase project URL and key first (above).');
    await applySyncConfigIfChanged({ url, anonKey });
    return fn();
  }

  const signedIn = ['idle', 'syncing', 'offline', 'error'].includes(st.state);

  // Shown above the account form while signing in (fill it in first), and at the bottom once signed in.
  const projectSection = (
    <Section title="Supabase project">
      <form onSubmit={saveServer}>
        <label className="field">
          <span>Project URL</span>
          <input id="sync-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" />
        </label>
        <label className="field">
          <span>Publishable key (or legacy anon key)</span>
          <input
            id="sync-key"
            value={anonKey}
            onChange={(e) => setAnonKey(e.target.value)}
            spellCheck={false}
            placeholder="sb_publishable_..."
          />
        </label>
        <button className="btn" disabled={a.busy}>
          Save
        </button>
        <p className="muted small">
          {signedIn
            ? 'Changing these signs you out, because a login belongs to one project. Clear both fields and save to turn sync off.'
            : 'See README.md for the setup steps. Sign in below saves these for you.'}
        </p>
      </form>
    </Section>
  );

  return (
    <>
      <Section title="Status">
        <p>
          {st.state === 'off' && 'Sync is off. Your data lives only on this device (plus any backups).'}
          {st.state === 'signed-out' && 'Supabase is set up, but you are not signed in on this device.'}
          {['idle', 'syncing', 'offline', 'error'].includes(st.state) && (
            <>
              Signed in as <strong>{st.email}</strong>.{' '}
              {st.lastSync && `Last sync ${new Date(st.lastSync).toLocaleString()}.`}
            </>
          )}
          {st.state === 'vault-mismatch' && 'This account holds data from a different vault. Sign in again below to merge it.'}
        </p>
        {st.error && <p className="error">{st.error}</p>}
        <StorageUsage />
        {st.state !== 'off' && st.state !== 'signed-out' && (
          <div className="row">
            <button className="btn" onClick={() => void syncNow()} disabled={st.state === 'syncing'}>
              Sync now
            </button>
            <button className="btn" onClick={() => void a.run(async () => void (await signOut()))}>
              Sign out
            </button>
          </div>
        )}
      </Section>

      {!signedIn && projectSection}

      {!signedIn && !mismatch && (
        <Section title="Account">
          <p className="muted small">
            This is your Supabase login, used only to store your encrypted data. It is separate from your encryption
            passphrase, which never leaves this device.
          </p>
          <form onSubmit={(e) => e.preventDefault()}>
            <label className="field">
              <span>Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
            </label>
            <label className="field">
              <span>Account password</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </label>
            <div className="row">
              <button
                className="btn primary"
                disabled={a.busy}
                onClick={() =>
                  a.run(() =>
                    withFormConfig(async () => {
                      await signIn(email, password);
                      return afterSignIn();
                    }),
                  )
                }
              >
                Sign in
              </button>
              <button
                type="button"
                className="btn"
                disabled={a.busy}
                onClick={() =>
                  a.run(() =>
                    withFormConfig(async () => {
                      const r = await signUp(email, password);
                      if (r === 'confirm-email') return 'Check your email to confirm the account, then sign in here.';
                      return afterSignIn();
                    }),
                  )
                }
              >
                Create account
              </button>
            </div>
          </form>
        </Section>
      )}

      {mismatch && (
        <AdoptVault
          vault={mismatch}
          onDone={() => {
            // the merge form closes, so its parent shows the result
            setMismatch(null);
            a.show('Merged. Both devices now share the same data.');
          }}
        />
      )}

      <ErrorText error={a.error} />
      {a.message && <p className="ok">{a.message}</p>}

      {signedIn && projectSection}
    </>
  );
}

function AdoptVault({ vault, onDone }: { vault: Vault; onDone: () => void }) {
  const [secret, setSecret] = useState('');
  const [kind, setKind] = useState<SecretKind>('passphrase');
  const a = useAction();
  return (
    <Section title="Merge with your other device">
      <p className="muted small">
        Enter the passphrase you chose on the <strong>other</strong> device. Everything on this device will be re-encrypted
        and merged into that data, and from then on both devices use that passphrase.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void a.run(async () => {
            await adoptVault(vault, secret, kind);
            await syncNow();
            onDone();
          });
        }}
      >
        <label className="field">
          <span>{kind === 'passphrase' ? "Other device's passphrase" : 'Recovery key'}</span>
          <input type={kind === 'passphrase' ? 'password' : 'text'} value={secret} onChange={(e) => setSecret(e.target.value)} />
        </label>
        <button type="button" className="link-btn" onClick={() => setKind(kind === 'passphrase' ? 'recovery' : 'passphrase')}>
          {kind === 'passphrase' ? 'Use the recovery key instead' : 'Use the passphrase instead'}
        </button>
        <ErrorText error={a.error} />
        <button className="btn primary" disabled={a.busy || !secret}>
          {a.busy ? 'Merging…' : 'Unlock and merge'}
        </button>
      </form>
    </Section>
  );
}

// ---------- backups ----------

function BackupSettingsPanel() {
  const [last, setLast] = useState<number | undefined>();
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | undefined>();
  const [settings, setSettings] = useState<BackupSettings | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [secret, setSecret] = useState('');
  const [kind, setKind] = useState<SecretKind>('passphrase');
  const a = useAction();

  const refresh = () => {
    void lastBackupAt().then(setLast);
    void getBackupFolder().then(setFolder);
    void getBackupSettings().then(setSettings);
  };
  useEffect(refresh, []);

  const updateSettings = (patch: Partial<BackupSettings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    void saveBackupSettings(next);
  };

  return (
    <>
      <Section title="Back up now">
        <p className="muted small">
          {last ? `Last backup: ${new Date(last).toLocaleString()}.` : 'No backup yet.'} Encrypted backups are safe to keep in
          OneDrive, Google Drive or on a USB stick. They open with your passphrase or recovery key, even without Supabase.
        </p>
        <StorageUsage />
        <div className="row wrap">
          <button className="btn primary" disabled={a.busy} onClick={() => a.run(async () => { await downloadEncryptedBackup(); refresh(); return 'Backup downloaded.'; })}>
            Download encrypted backup
          </button>
          <button
            className="btn"
            disabled={a.busy}
            onClick={() =>
              confirm('This export is NOT encrypted: anyone with the file can read your tasks and images. Continue?') &&
              a.run(async () => { await downloadPlainExport(); return 'Readable export downloaded.'; })
            }
          >
            Download readable export (.zip)
          </button>
        </div>
      </Section>

      <Section title="Automatic backups to a folder">
        {!folderBackupSupported() ? (
          <p className="muted small">
            Not supported in this browser (only Chrome or Edge on a computer). On your phone, use "Download encrypted backup" now and then.
          </p>
        ) : (
          <>
            <p className="muted small">
              Pick a folder, for example one inside OneDrive. Whenever the app opens and a backup is due, it writes a new
              encrypted backup there and deletes the oldest ones.
            </p>
            <p>
              Folder: <strong>{folder ? folder.name : 'none chosen'}</strong>
            </p>
            <div className="row wrap">
              <button className="btn" onClick={() => a.run(async () => { await chooseBackupFolder(); refresh(); })}>
                {folder ? 'Change folder' : 'Choose folder'}
              </button>
              {folder && (
                <>
                  <button
                    className="btn"
                    disabled={a.busy}
                    onClick={() =>
                      a.run(async () => {
                        const r = await runFolderBackup({ force: true, interactive: true });
                        refresh();
                        return r === 'done' ? 'Backup written to the folder.' : `Backup not written (${r}).`;
                      })
                    }
                  >
                    Back up to folder now
                  </button>
                  <button className="btn" onClick={() => a.run(async () => { await clearBackupFolder(); refresh(); })}>
                    Stop
                  </button>
                </>
              )}
            </div>
            {settings && folder && (
              <div className="detail-grid">
                <label className="field">
                  <span>How often</span>
                  <select value={settings.intervalDays} onChange={(e) => updateSettings({ intervalDays: Number(e.target.value) })}>
                    <option value={1}>Daily</option>
                    <option value={3}>Every 3 days</option>
                    <option value={7}>Weekly</option>
                  </select>
                </label>
                <label className="field">
                  <span>Keep the newest</span>
                  <select value={settings.keep} onChange={(e) => updateSettings({ keep: Number(e.target.value) })}>
                    {[7, 14, 30, 60].map((n) => (
                      <option key={n} value={n}>
                        {n} backups
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </>
        )}
      </Section>

      <Section title="Restore from a backup">
        <p className="muted small">
          Merges the backup into what is here. For each task, the newer version wins, so an old backup never overwrites newer
          changes.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!file) return;
            void a.run(async () => {
              const n = await importBackup(await readBackupFile(file), secret, kind);
              setSecret('');
              return `Restore finished: ${n} item(s) added or updated.`;
            });
          }}
        >
          <label className="field">
            <span>Backup file</span>
            <input type="file" accept=".zip,.json,application/zip,application/json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <label className="field">
            <span>{kind === 'passphrase' ? 'Passphrase used when the backup was made' : 'Recovery key'}</span>
            <input type={kind === 'passphrase' ? 'password' : 'text'} value={secret} onChange={(e) => setSecret(e.target.value)} />
          </label>
          <button type="button" className="link-btn" onClick={() => setKind(kind === 'passphrase' ? 'recovery' : 'passphrase')}>
            {kind === 'passphrase' ? 'Use a recovery key instead' : 'Use a passphrase instead'}
          </button>
          <div>
            <button className="btn" disabled={a.busy || !file || !secret}>
              Restore
            </button>
          </div>
        </form>
      </Section>

      <MsTodoImport />

      <ErrorText error={a.error} />
      {a.message && <p className="ok">{a.message}</p>}
    </>
  );
}

// ---------- security ----------

function SecuritySettings({ onLocked }: { onLocked: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmNext, setConfirmNext] = useState('');
  const [rkPass, setRkPass] = useState('');
  const [newRk, setNewRk] = useState<string | null>(null);
  const a = useAction();

  if (newRk) return <RecoveryKeyPanel recoveryKey={newRk} onDone={() => setNewRk(null)} />;

  return (
    <>
      <Section title="Lock">
        <p className="muted small">Forgets the key on this device. You'll need your passphrase to get back in.</p>
        <button
          className="btn"
          onClick={async () => {
            await lock();
            forgetBackgrounds();
            onLocked();
          }}
        >
          Lock now
        </button>
      </Section>

      <Section title="Change passphrase">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (next.length < 10) return void a.run(async () => { throw new Error('Use at least 10 characters.'); });
            if (next !== confirmNext) return void a.run(async () => { throw new Error('The new passphrases do not match.'); });
            void a.run(async () => {
              const vault = await changePassphrase(current, next);
              await pushVault(vault).catch(() => {});
              setCurrent('');
              setNext('');
              setConfirmNext('');
              return 'Passphrase changed. Other devices will use the new one next time they unlock.';
            });
          }}
        >
          <label className="field">
            <span>Current passphrase</span>
            <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
          </label>
          <label className="field">
            <span>New passphrase</span>
            <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
          </label>
          <label className="field">
            <span>Repeat new passphrase</span>
            <input type="password" value={confirmNext} onChange={(e) => setConfirmNext(e.target.value)} autoComplete="new-password" />
          </label>
          <button className="btn" disabled={a.busy || !current || !next}>
            Change passphrase
          </button>
        </form>
      </Section>

      <Section title="New recovery key">
        <p className="muted small">Replaces your recovery key. The old one stops working (except in older backup files).</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void a.run(async () => {
              const r = await newRecoveryKey(rkPass);
              await pushVault(r.vault).catch(() => {});
              setRkPass('');
              setNewRk(r.recoveryKey);
            });
          }}
        >
          <label className="field">
            <span>Current passphrase</span>
            <input type="password" value={rkPass} onChange={(e) => setRkPass(e.target.value)} autoComplete="current-password" />
          </label>
          <button className="btn" disabled={a.busy || !rkPass}>
            Make a new recovery key
          </button>
        </form>
      </Section>

      <ErrorText error={a.error} />
      {a.message && <p className="ok">{a.message}</p>}
    </>
  );
}

// ---------- reminders ----------

function ReminderSettings() {
  const [perm, setPerm] = useState(notificationPermission());
  return (
    <>
      <Section title="Notifications">
        <p className="muted small">
          When a task has a due date <em>and</em> a time, you get a notification at that time while the app is open or
          recently used. To get them when the app is closed too, see below. The app icon also shows a badge with the number of tasks due today or overdue.
        </p>
        {perm === 'unsupported' && <p>This browser doesn't support notifications.</p>}
        {perm === 'granted' && <p className="ok">Notifications are on.</p>}
        {perm === 'denied' && <p className="error">Notifications are blocked. Allow them in your browser's site settings.</p>}
        {perm === 'default' && (
          <button className="btn primary" onClick={async () => setPerm(await enableNotifications())}>
            Turn on notifications
          </button>
        )}
      </Section>
      <ClosedAppReminders />
    </>
  );
}

function ClosedAppReminders() {
  const status = usePushStatus();
  const a = useAction();
  const [key, setKey] = useState('');
  const [made, setMade] = useState(false);
  const [showKey, setShowKey] = useState(false);

  if (!pushSupported()) {
    return (
      <Section title="When the app is closed">
        <p className="muted small">This browser can't receive notifications while the app is closed.</p>
      </Section>
    );
  }

  return (
    <Section title="When the app is closed">
      <p className="muted small">
        Get reminders even when the app isn't open, sent by the app's own server on Cloudflare. Each device encrypts
        its reminders before they leave it, so neither the server nor the push service can read them. The server only
        learns <em>when</em> reminders are due and how many there are.
      </p>
      {status.on ? (
        <>
          <p className="ok">On for this device.</p>
          {status.scheduled !== null && (
            <p className="muted small">
              {status.scheduled === 1 ? '1 upcoming reminder' : `${status.scheduled} upcoming reminders`} for this device
              {status.lastSync && `, updated ${new Date(status.lastSync).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`}.
            </p>
          )}
          {status.error && <p className="error">{status.error}</p>}
          <div className="row">
            <button
              className="btn"
              disabled={a.busy}
              onClick={() =>
                a.run(async () => {
                  await sendTestPush(10);
                  return 'A test notification arrives in about 10 seconds. Close the app now to see it arrive while closed.';
                })
              }
            >
              Send a test notification
            </button>
            <button className="btn" disabled={a.busy} onClick={() => a.run(turnOffPush)}>
              Turn off for this device
            </button>
          </div>
          <button className="link-btn" onClick={() => setShowKey(!showKey)}>
            {showKey ? 'Hide the server key' : 'Show the server key (for your other devices)'}
          </button>
          {showKey && <code className="recovery-key">{pushServerKey()}</code>}
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void a.run(async () => {
              await turnOnPush(key);
              setKey('');
              setMade(false);
              return 'Reminders will now reach this device while the app is closed.';
            });
          }}
        >
          <label className="field">
            <span>Server key</span>
            <input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="The PUSH_SECRET from Cloudflare"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          {made && (
            <div className="setup-steps small">
              <p>
                <strong>Add this key to Cloudflare first</strong>, then press Turn on:
              </p>
              <ol>
                <li>Copy the key above (keep it private).</li>
                <li>
                  Cloudflare dashboard → <em>Workers &amp; Pages</em> → <em>todo-app-native</em> → <em>Settings</em> →{' '}
                  <em>Variables and Secrets</em> → <em>Add</em>.
                </li>
                <li>
                  Type <em>Secret</em>, name <code>PUSH_SECRET</code>, paste the key as the value, and deploy.
                </li>
              </ol>
              <p>On your other devices, enter the same key here.</p>
            </div>
          )}
          <div className="row">
            <button className="btn primary" disabled={a.busy || !key.trim()}>
              Turn on
            </button>
            {!made && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setKey(newServerKey());
                  setMade(true);
                }}
              >
                Make a new server key
              </button>
            )}
          </div>
        </form>
      )}
      <ErrorText error={a.error} />
      {a.message && <p className="ok">{a.message}</p>}
    </Section>
  );
}

// ---------- appearance ----------

/** The window art a theme offers, each shown as a small window in that style (the theme's CSS
 *  draws them from data-win). */
function WindowStylePicker({ scheme }: { scheme: Scheme }) {
  const { prefs } = useTheme();
  const offered = THEMES[scheme].style?.windowStyles;
  if (!offered?.length) return null;
  const current = windowStyleFor(scheme, prefs);
  return (
    <div className="field">
      <span id="win-style-label">
        Window style
      </span>
      <div className="win-styles" role="radiogroup" aria-labelledby="win-style-label">
        {offered.map((w) => (
          <button
            key={w.id}
            type="button"
            role="radio"
            aria-checked={current === w.id}
            className={`win-swatch${current === w.id ? ' on' : ''}`}
            data-win={w.id}
            onClick={() => setThemePrefs({ windowStyles: { ...prefs.windowStyles, [scheme]: w.id } })}
          >
            {w.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function AppearanceSettings() {
  const { prefs } = useTheme();
  const [preview, setPreview] = useState<Celebration | null>(null);
  return (
    <>
      <Section title="Theme">
        <div className="segmented theme-picker" role="radiogroup" aria-label="Theme">
          {([['system', 'System'], ...SCHEMES.map((s) => [s, THEMES[s].label])] as [ThemeMode, string][]).map(([mode, label]) => (
            <button
              key={mode}
              role="radio"
              aria-checked={prefs.mode === mode}
              className={prefs.mode === mode ? 'on' : ''}
              onClick={() => setThemePrefs({ mode })}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="muted small" aria-live="polite">
          {prefs.mode === 'system'
            ? "System follows your device's light or dark setting, using the Light or Dark theme."
            : THEMES[prefs.mode].description}
        </p>
        {prefs.mode !== 'system' && THEMES[prefs.mode].style?.font && (
          <label className="check-row">
            <input type="checkbox" checked={prefs.themeFont} onChange={(e) => setThemePrefs({ themeFont: e.target.checked })} />
            <span>Use the theme's font ({THEMES[prefs.mode].style!.font})</span>
          </label>
        )}
        {prefs.mode !== 'system' && <WindowStylePicker scheme={prefs.mode} />}
      </Section>
      <Section title="Sound">
        <label className="check-row">
          <input
            type="checkbox"
            checked={prefs.sounds}
            onChange={(e) => {
              setThemePrefs({ sounds: e.target.checked });
              if (e.target.checked) playSound('check'); // a sample, so you know what you turned on
            }}
          />
          <span>Play sounds</span>
        </label>
        <p className="muted small">
          Menu sounds when you check and uncheck tasks. They come with the {new Intl.ListFormat('en', { type: 'conjunction' }).format(WITH_SOUNDS.map((s) => THEMES[s].label))}{' '}
          theme{WITH_SOUNDS.length > 1 ? 's' : ''}; other themes stay silent.
        </p>
      </Section>
      <Section title="Celebrations">
        <p className="muted small">
          Completing the last task in My Day or Today plays one of these at random, never the same one twice in a row. Tap one to
          preview it.
        </p>
        <div className="celebration-list">
          {CELEBRATIONS.map((c) => (
            <button key={c} className="btn" onClick={() => setPreview(c)}>
              {CELEBRATION_NAMES[c]}
            </button>
          ))}
        </div>
        {preview && <CelebrationPreview kind={preview} onClose={() => setPreview(null)} />}
      </Section>
      <Section title="Accent color">
        <ColorPicker value={prefs.accent} onChange={(accent) => setThemePrefs({ accent })} label="Accent color" />
        <p className="muted small">
          Used for buttons and highlights in Today, Upcoming and the other views.
          {prefs.accent !== DEFAULT_ACCENT && (
            <>
              {' '}
              <button className="link-btn inline" onClick={() => setThemePrefs({ accent: DEFAULT_ACCENT })}>
                Reset
              </button>
            </>
          )}
        </p>
      </Section>
      <Section title="Lists">
        <label className="check-row">
          <input type="checkbox" checked={prefs.listColors} onChange={(e) => setThemePrefs({ listColors: e.target.checked })} />
          <span>Color each list with its own color</span>
        </label>
        <p className="muted small">
          Inside a list, buttons, highlights and a soft tint take the list's color. Set a list's color and background
          ({BACKGROUND_PRESETS.map((p) => p.label.toLowerCase()).join(', ')} or your own photo) with the pencil button next to
          its name.
        </p>
      </Section>
      <Section title="My Day">
        <label className="check-row">
          <input type="checkbox" checked={prefs.quote} onChange={(e) => {
              setThemePrefs({ quote: e.target.checked });
              if (e.target.checked) showQuote(); // turning it on shows it now, even if hidden earlier today
            }} />
          <span>Show a daily quote</span>
        </label>
        <p className="muted small">
          A line from a game or anime at the top of My Day, a new one each day. The × on it hides it until tomorrow; the quote button at the top of My Day brings it back.
        </p>
      </Section>
      <p className="muted small">Appearance is saved on this device only, so each device can have its own.</p>
    </>
  );
}
