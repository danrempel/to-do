import { useEffect, useState, type FormEvent } from 'react';
import { ErrorText, errorMessage, Icon } from './ui';
import { joinVault, setupNewVault, unlock } from '../lib/vault';
import { fetchRemoteVault, getSyncConfig, saveSyncConfig, signIn } from '../lib/sync';
import { importBackup, readBackupFile } from '../lib/backup';
import type { SecretKind } from '../lib/crypto';

const MIN_PASSPHRASE = 10;

function Brand() {
  return (
    <div className="brand">
      <img src="/icon.svg" alt="" width={48} height={48} />
      <h1>Todo</h1>
    </div>
  );
}

function RememberBox({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check-row">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      Stay unlocked on this device
    </label>
  );
}

function SecretInput({
  kind,
  setKind,
  value,
  setValue,
  autoFocus,
}: {
  kind: SecretKind;
  setKind: (k: SecretKind) => void;
  value: string;
  setValue: (v: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <>
      <label className="field">
        <span>{kind === 'passphrase' ? 'Passphrase' : 'Recovery key'}</span>
        <input
          type={kind === 'passphrase' ? 'password' : 'text'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus={autoFocus}
          autoComplete={kind === 'passphrase' ? 'current-password' : 'off'}
          spellCheck={false}
          placeholder={kind === 'recovery' ? 'XXXX-XXXX-XXXX-…' : undefined}
        />
      </label>
      <button type="button" className="link-btn" onClick={() => setKind(kind === 'passphrase' ? 'recovery' : 'passphrase')}>
        {kind === 'passphrase' ? 'Use my recovery key instead' : 'Use my passphrase instead'}
      </button>
    </>
  );
}

// ---------- unlock ----------

export function UnlockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const [secret, setSecret] = useState('');
  const [kind, setKind] = useState<SecretKind>('passphrase');
  const [rememberKey, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unlock(secret, kind, rememberKey);
      onUnlocked();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gate">
      <form className="card" onSubmit={submit}>
        <Brand />
        <p className="muted">Your data is encrypted. Enter your passphrase to unlock it.</p>
        <SecretInput kind={kind} setKind={setKind} value={secret} setValue={setSecret} autoFocus />
        <RememberBox value={rememberKey} onChange={setRemember} />
        <ErrorText error={error} />
        <button className="btn primary" disabled={busy || !secret}>
          {busy ? 'Unlocking…' : 'Unlock'}
        </button>
      </form>
    </div>
  );
}

// ---------- first run ----------

type Mode = 'choose' | 'new' | 'connect' | 'restore';

export function WelcomeScreen({ onReady }: { onReady: (recoveryKey?: string) => void }) {
  const [mode, setMode] = useState<Mode>('choose');
  return (
    <div className="gate">
      <div className="card">
        <Brand />
        {mode === 'choose' && (
          <>
            <p className="muted">A private to-do list. Everything is encrypted on your device before it is stored or synced.</p>
            <div className="choice-list">
              <button className="choice" onClick={() => setMode('new')}>
                <strong>Start fresh</strong>
                <span>First time using the app.</span>
              </button>
              <button className="choice" onClick={() => setMode('connect')}>
                <strong>Connect to my account</strong>
                <span>Already using it on another device with sync.</span>
              </button>
              <button className="choice" onClick={() => setMode('restore')}>
                <strong>Restore a backup file</strong>
                <span>From an encrypted backup you saved earlier.</span>
              </button>
            </div>
          </>
        )}
        {mode === 'new' && <NewVaultForm onBack={() => setMode('choose')} onDone={(rk) => onReady(rk)} />}
        {mode === 'connect' && <ConnectForm onBack={() => setMode('choose')} onDone={() => onReady()} />}
        {mode === 'restore' && <RestoreForm onBack={() => setMode('choose')} onDone={() => onReady()} />}
      </div>
    </div>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="link-btn back" onClick={onClick}>
      <Icon name="back" size={16} /> Back
    </button>
  );
}

function NewVaultForm({ onBack, onDone }: { onBack: () => void; onDone: (recoveryKey: string) => void }) {
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [rememberKey, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pass.length < MIN_PASSPHRASE) return setError(`Use at least ${MIN_PASSPHRASE} characters. A few random words works well.`);
    if (pass !== confirm) return setError('The two passphrases do not match.');
    setBusy(true);
    setError(null);
    try {
      onDone(await setupNewVault(pass, rememberKey));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <BackButton onClick={onBack} />
      <h2>Choose a passphrase</h2>
      <p className="muted">
        It encrypts all your data and never leaves this device. <strong>Nobody can reset it</strong>, so pick something
        memorable, like four or five random words.
      </p>
      <label className="field">
        <span>Passphrase</span>
        <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus autoComplete="new-password" />
      </label>
      <label className="field">
        <span>Repeat passphrase</span>
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      </label>
      <RememberBox value={rememberKey} onChange={setRemember} />
      <ErrorText error={error} />
      <button className="btn primary" disabled={busy}>
        {busy ? 'Creating…' : 'Create'}
      </button>
    </form>
  );
}

function ConnectForm({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const [step, setStep] = useState<'server' | 'account' | 'unlock'>('server');
  const [url, setUrl] = useState('');
  const [anonKey, setAnonKey] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [secret, setSecret] = useState('');
  const [kind, setKind] = useState<SecretKind>('passphrase');
  const [rememberKey, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getSyncConfig().then((cfg) => {
      if (cfg) {
        setUrl(cfg.url);
        setAnonKey(cfg.anonKey);
      }
    });
  }, []);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'server')
      return run(async () => {
        await saveSyncConfig({ url, anonKey });
        setStep('account');
      });
    if (step === 'account')
      return run(async () => {
        await signIn(email, password);
        if (!(await fetchRemoteVault())) throw new Error('No data found for this account yet. Choose "Start fresh" on your first device, then connect sync from Settings.');
        setStep('unlock');
      });
    return run(async () => {
      const vault = await fetchRemoteVault();
      if (!vault) throw new Error('No data found for this account.');
      await joinVault(vault, secret, kind, rememberKey);
      onDone();
    });
  };

  return (
    <form onSubmit={submit}>
      <BackButton onClick={onBack} />
      {step === 'server' && (
        <>
          <h2>Your Supabase project</h2>
          <p className="muted">
            In Supabase, the <strong>Connect</strong> button at the top of your project shows both. Never use the secret or
            service_role key.
          </p>
          <label className="field">
            <span>Project URL</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" autoFocus />
          </label>
          <label className="field">
            <span>Publishable key (or legacy anon key)</span>
            <input value={anonKey} onChange={(e) => setAnonKey(e.target.value)} spellCheck={false} placeholder="sb_publishable_..." />
          </label>
        </>
      )}
      {step === 'account' && (
        <>
          <h2>Sign in</h2>
          <p className="muted small">
            No account yet? Go back, choose <strong>Start fresh</strong>, then create your account in Settings → Sync. Use
            this screen only on your second device.
          </p>
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus />
          </label>
          <label className="field">
            <span>Account password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </label>
        </>
      )}
      {step === 'unlock' && (
        <>
          <h2>Unlock your data</h2>
          <p className="muted">Enter the encryption passphrase you chose on your first device.</p>
          <SecretInput kind={kind} setKind={setKind} value={secret} setValue={setSecret} autoFocus />
          <RememberBox value={rememberKey} onChange={setRemember} />
        </>
      )}
      <ErrorText error={error} />
      <button className="btn primary" disabled={busy}>
        {busy ? 'Working…' : step === 'unlock' ? 'Unlock' : 'Continue'}
      </button>
    </form>
  );
}

function RestoreForm({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [secret, setSecret] = useState('');
  const [kind, setKind] = useState<SecretKind>('passphrase');
  const [rememberKey, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return setError('Choose a backup file first.');
    setBusy(true);
    setError(null);
    try {
      await importBackup(await readBackupFile(file), secret, kind, rememberKey);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <BackButton onClick={onBack} />
      <h2>Restore a backup</h2>
      <label className="field">
        <span>Backup file (.zip, or .json from older versions)</span>
        <input type="file" accept=".zip,.json,application/zip,application/json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <p className="muted">Use the passphrase (or recovery key) you had when the backup was made.</p>
      <SecretInput kind={kind} setKind={setKind} value={secret} setValue={setSecret} />
      <RememberBox value={rememberKey} onChange={setRemember} />
      <ErrorText error={error} />
      <button className="btn primary" disabled={busy || !file || !secret}>
        {busy ? 'Restoring…' : 'Restore'}
      </button>
    </form>
  );
}

// ---------- recovery key ----------

export function RecoveryKeyScreen({ recoveryKey, onDone }: { recoveryKey: string; onDone: () => void }) {
  return (
    <div className="gate">
      <div className="card">
        <Brand />
        <RecoveryKeyPanel recoveryKey={recoveryKey} onDone={onDone} />
      </div>
    </div>
  );
}

export function RecoveryKeyPanel({ recoveryKey, onDone }: { recoveryKey: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  function download() {
    const text = `Todo app recovery key\n\n${recoveryKey}\n\nThis unlocks your encrypted data if you forget your passphrase.\nKeep it somewhere safe and private (a password manager, or printed).\n`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = 'todo-recovery-key.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  return (
    <div>
      <h2>Save your recovery key</h2>
      <p className="muted">
        If you ever forget your passphrase, this key is the <strong>only</strong> way back into your data. Store it in a
        password manager or print it. It is shown only now.
      </p>
      <code className="recovery-key">{recoveryKey}</code>
      <div className="row">
        <button
          type="button"
          className="btn"
          onClick={() => navigator.clipboard.writeText(recoveryKey).then(() => setCopied(true))}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" className="btn" onClick={download}>
          Download .txt
        </button>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        I have saved my recovery key somewhere safe
      </label>
      <button className="btn primary" disabled={!saved} onClick={onDone}>
        Continue
      </button>
    </div>
  );
}
