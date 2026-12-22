import { useEffect, useRef, useState } from 'react';
import { ErrorText, errorMessage } from './ui';
import { GraphClient, redirectUri, saveClientId, savedClientId, signIn, validClientId, type Access } from '../lib/msgraph';
import { importByDefault } from '../lib/mstodo';
import {
  attachmentsAllowed,
  countToImport,
  readEverything,
  runImport,
  type FoundList,
  type ImportProgress,
  type ImportResult,
} from '../lib/mstodoImport';

type Step =
  | { kind: 'start' }
  | { kind: 'signing' }
  | { kind: 'reading'; name: string; i: number; n: number }
  | { kind: 'choose'; found: FoundList[]; filesOk: boolean; access: Access }
  | { kind: 'importing'; progress: ImportProgress }
  | { kind: 'done'; result: ImportResult };

/**
 * Settings → Backups: a one-time import from Microsoft To Do. Everything is read into memory,
 * shown for choosing, and then saved like any other task (encrypted). The Microsoft token lives
 * in this component's memory only and is dropped when it closes.
 */
export function MsTodoImport() {
  const [clientId, setClientId] = useState(savedClientId);
  const [showSetup, setShowSetup] = useState(() => !savedClientId());
  const [step, setStep] = useState<Step>({ kind: 'start' });
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [includeCompleted, setIncludeCompleted] = useState(false);
  const [skipFiles, setSkipFiles] = useState(false);
  const client = useRef<GraphClient | null>(null);
  const abort = useRef<AbortController | null>(null);

  // closing Settings stops a sign-in or import that is still running (and forgets the token)
  useEffect(() => () => abort.current?.abort(), []);

  const fail = (e: unknown) => {
    if (e instanceof DOMException && e.name === 'AbortError') return;
    setError(errorMessage(e));
  };

  async function start(access: Access = 'read') {
    setError(null);
    const id = clientId.trim();
    saveClientId(id);
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setStep({ kind: 'signing' });
    try {
      const token = await signIn(id, ctl.signal, access);
      client.current = new GraphClient(token, ctl.signal);
      setShowSetup(false);
      setStep({ kind: 'reading', name: '', i: 0, n: 0 });
      const found = await readEverything(client.current, (name, i, n) => setStep({ kind: 'reading', name, i, n }));
      const filesOk = await attachmentsAllowed(client.current, found);
      setChosen(new Set(found.filter((f) => importByDefault(f.list)).map((f) => f.list.id)));
      setSkipFiles(false);
      setStep({ kind: 'choose', found, filesOk, access });
    } catch (e) {
      fail(e);
      setStep({ kind: 'start' });
    }
  }

  async function go(found: FoundList[], skip: boolean) {
    setError(null);
    const lists = found.filter((f) => chosen.has(f.list.id));
    setStep({ kind: 'importing', progress: { done: 0, total: countToImport(lists, includeCompleted), files: 0, current: '' } });
    try {
      const result = await runImport(client.current!, lists, includeCompleted, (progress) => setStep({ kind: 'importing', progress }), {
        skipFiles: skip,
      });
      setStep({ kind: 'done', result });
    } catch (e) {
      fail(e);
      setStep({ kind: 'start' });
    } finally {
      client.current = null; // the token isn't needed any more
    }
  }

  function cancel() {
    abort.current?.abort();
    client.current = null;
    setStep({ kind: 'start' });
  }

  return (
    <section className="settings-section">
      <h3>Import from Microsoft To Do</h3>

      {step.kind === 'start' && (
        <>
          <p className="muted small">
            Copies your lists and tasks from Microsoft To Do, with notes, due dates, steps, repeats, important flags and
            attachments. Your tasks go from Microsoft straight to this device and are encrypted here; nothing passes
            through any other server. You can run it again later: tasks already imported are skipped.
          </p>
          <p className="muted small">
            Works best on a computer: sign-in opens a pop-up window. Imported tasks then sync to your other devices.
          </p>
          <label className="field">
            <span>Client ID of your app registration</span>
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button type="button" className="link-btn" onClick={() => setShowSetup(!showSetup)}>
            {showSetup ? 'Hide the setup steps' : 'How to get a client ID'}
          </button>
          {showSetup && <SetupSteps />}
          <div className="row">
            <button className="btn primary" disabled={!validClientId(clientId)} onClick={() => void start()}>
              Sign in to Microsoft
            </button>
          </div>
        </>
      )}

      {step.kind === 'signing' && (
        <>
          <p>Sign in to Microsoft in the pop-up window…</p>
          <div className="row">
            <button className="btn" onClick={cancel}>
              Cancel
            </button>
          </div>
        </>
      )}

      {step.kind === 'reading' && (
        <>
          <p>
            Reading your tasks{step.n ? ` (list ${step.i + 1} of ${step.n}: ${step.name})` : ''}…
          </p>
          <div className="row">
            <button className="btn" onClick={cancel}>
              Cancel
            </button>
          </div>
        </>
      )}

      {step.kind === 'choose' && !step.filesOk && (
        <div className="setup-steps small">
          {step.access === 'read' ? (
            <>
              <p>
                <strong>Microsoft won't share your attachments with read-only access.</strong> This is a known Microsoft
                problem with personal accounts. Signing in again with permission to read and write tasks usually gets
                around it. This app still only reads: it never changes anything in Microsoft To Do, and the sign-in is
                forgotten after the import.
              </p>
              <div className="row">
                <button className="btn primary" onClick={() => void start('readwrite')}>
                  Sign in again, allowing changes
                </button>
              </div>
            </>
          ) : (
            <p>
              <strong>Microsoft still won't share your attachments</strong>, even with read-and-write access. You can import
              without them: each task that had attachments gets a note saying so.
            </p>
          )}
          <label className="check-row">
            <input type="checkbox" checked={skipFiles} onChange={(e) => setSkipFiles(e.target.checked)} />
            <span>Import without attachments</span>
          </label>
        </div>
      )}

      {step.kind === 'choose' && (
        <ChooseLists
          found={step.found}
          chosen={chosen}
          setChosen={setChosen}
          includeCompleted={includeCompleted}
          setIncludeCompleted={setIncludeCompleted}
          blocked={!step.filesOk && !skipFiles}
          onImport={() => void go(step.found, !step.filesOk)}
          onCancel={cancel}
        />
      )}

      {step.kind === 'importing' && (
        <>
          <p>
            Importing… {step.progress.done} of {step.progress.total} tasks
            {step.progress.files ? `, ${step.progress.files} attachment${step.progress.files === 1 ? '' : 's'}` : ''}
          </p>
          <progress className="import-progress" max={Math.max(1, step.progress.total)} value={step.progress.done} />
          {step.progress.current && <p className="muted small import-current">{step.progress.current}</p>}
          <p className="muted small">Keep this window open until it finishes.</p>
          <div className="row">
            <button className="btn" onClick={cancel}>
              Stop
            </button>
          </div>
        </>
      )}

      {step.kind === 'done' && (
        <>
          <p className="ok">
            Import finished: {plural(step.result.tasks, 'task')}
            {step.result.files ? `, ${plural(step.result.files, 'attachment')}` : ''}
            {step.result.lists ? `, ${plural(step.result.lists, 'new list', 'new lists')}` : ''}.
            {step.result.skipped ? ` ${plural(step.result.skipped, 'task was', 'tasks were')} already here and skipped.` : ''}
          </p>
          {step.result.problems.length > 0 && (
            <div className="setup-steps small">
              <p>
                <strong>Some things couldn't be imported:</strong>
              </p>
              <ul>
                {step.result.problems.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="row">
            <button className="btn" onClick={() => setStep({ kind: 'start' })}>
              Done
            </button>
          </div>
        </>
      )}

      <ErrorText error={error} />
    </section>
  );
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

function ChooseLists({
  found,
  chosen,
  setChosen,
  includeCompleted,
  setIncludeCompleted,
  blocked,
  onImport,
  onCancel,
}: {
  found: FoundList[];
  chosen: Set<string>;
  setChosen: (s: Set<string>) => void;
  includeCompleted: boolean;
  setIncludeCompleted: (v: boolean) => void;
  /** Waiting for a decision about attachments Microsoft won't share. */
  blocked: boolean;
  onImport: () => void;
  onCancel: () => void;
}) {
  const picked = found.filter((f) => chosen.has(f.list.id));
  const count = countToImport(picked, includeCompleted);
  const completed = picked.reduce((n, f) => n + f.completed, 0);
  const toggle = (id: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  };
  if (!found.length) {
    return (
      <>
        <p>No lists were found in Microsoft To Do.</p>
        <div className="row">
          <button className="btn" onClick={onCancel}>
            Back
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      <p className="muted small">Choose what to import. "Tasks" goes into your Inbox; other lists keep their names.</p>
      <ul className="import-lists">
        {found.map((f) => (
          <li key={f.list.id}>
            <label className="check-row">
              <input type="checkbox" checked={chosen.has(f.list.id)} onChange={(e) => toggle(f.list.id, e.target.checked)} />
              <span>
                {f.list.wellknownListName === 'defaultList' ? 'Tasks → Inbox' : f.list.displayName}
                <span className="muted small">
                  {' '}
                  · {plural(f.open, 'open task')}
                  {f.completed ? `, ${f.completed} completed` : ''}
                  {f.withFiles ? `, ${f.withFiles} with attachments` : ''}
                  {f.already ? `, ${f.already} already imported` : ''}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <label className="check-row">
        <input type="checkbox" checked={includeCompleted} onChange={(e) => setIncludeCompleted(e.target.checked)} />
        <span>Include completed tasks{completed ? ` (${completed})` : ''}</span>
      </label>
      <div className="row">
        <button className="btn primary" disabled={!count || blocked} onClick={onImport}>
          {count ? `Import ${plural(count, 'task')}` : 'Nothing new to import'}
        </button>
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  );
}

function SetupSteps() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="setup-steps small">
      <p>
        Microsoft only lets apps you register read your tasks. Registering is free and done once. A personal account
        needs its own (free) Microsoft directory first:
      </p>
      <ol>
        <li>
          If you don't have one, sign up for a free Azure account at <em>azure.microsoft.com/free</em> with your Microsoft
          account. It asks for a card to confirm who you are; the free account isn't charged.
        </li>
        <li>
          In the <em>Microsoft Entra admin center</em> (entra.microsoft.com), go to <em>App registrations</em> →{' '}
          <em>New registration</em>.
        </li>
        <li>
          Name it (for example "ToDo import"). Under <em>Supported account types</em>, choose{' '}
          <em>Personal Microsoft accounts only</em>.
        </li>
        <li>
          Under <em>Redirect URI</em>, pick <em>Single-page application (SPA)</em> and enter:{' '}
          <code className="break">{redirectUri()}</code>{' '}
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              void navigator.clipboard?.writeText(redirectUri()).then(() => setCopied(true));
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </li>
        <li>
          Press <em>Register</em>, then copy the <em>Application (client) ID</em> from the Overview page into the box above.
        </li>
      </ol>
      <p>
        No secret or certificate is needed. At sign-in, Microsoft asks you to allow reading your tasks. The app never changes
        or deletes anything in Microsoft To Do.
      </p>
    </div>
  );
}
