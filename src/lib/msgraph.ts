/**
 * Reading Microsoft To Do through Microsoft Graph, for the one-time import (MsTodoImport.tsx).
 *
 * Sign-in is OAuth's authorization code flow with PKCE, the flow Microsoft documents for apps
 * that run in the browser: no client secret, and the code is only useful together with a random
 * verifier that never leaves this page. It runs in a popup so the app (and its unlocked data)
 * stays put; public/ms-signin/ receives the answer and passes it back over a BroadcastChannel.
 * The token only allows reading tasks (Tasks.Read) and is kept in memory, never stored.
 *
 * Everything goes from Microsoft straight to this device; our servers never see it.
 */
import { b64uEncode } from './base64url';
import { randomBytes } from './crypto';
import type { GraphList, GraphTask } from './mstodo';

/** Personal Microsoft accounts (outlook.com, hotmail.com, live.com). */
const AUTHORITY = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const GRAPH_BETA = 'https://graph.microsoft.com/beta';
/**
 * Read-only by default. Microsoft refuses attachments to read-only sign-ins on personal accounts
 * (a known Microsoft bug, contrary to its documentation), so the user can choose to sign in with
 * read-and-write instead. Either way this app only ever reads.
 */
export type Access = 'read' | 'readwrite';
const scopeFor = (access: Access) => (access === 'readwrite' ? 'Tasks.ReadWrite' : 'Tasks.Read');
const CLIENT_KEY = 'todo-mstodo-client';

export const redirectUri = () => `${location.origin}/ms-signin/`;

/** The app registration's client id. Not a secret: it only names the app at sign-in. */
export const savedClientId = () => localStorage.getItem(CLIENT_KEY) ?? '';
export const saveClientId = (id: string) => localStorage.setItem(CLIENT_KEY, id.trim());
export const validClientId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id.trim());

export class SignInError extends Error {
  name = 'SignInError';
}

/** Microsoft's sign-in errors in plain words, for the ones a setup mistake causes. */
function explain(error: string, description: string): string {
  if (/AADSTS50011/.test(description))
    return `Microsoft doesn't know this app's address. In the app registration, add ${redirectUri()} as a "Single-page application" redirect URI.`;
  if (/AADSTS700016|AADSTS700038/.test(description))
    return "Microsoft doesn't recognize that client ID. Check it against the app registration's Overview page.";
  if (/AADSTS9002326|AADSTS9002327/.test(description))
    return 'The redirect URI is registered as "Web". Register it as a "Single-page application" instead.';
  if (/AADSTS50020|AADSTS90072|unauthorized_client/.test(description + error))
    return 'This app registration doesn\'t accept personal accounts. Under Authentication, set "Supported account types" to include personal Microsoft accounts.';
  if (error === 'access_denied') return 'Sign-in was cancelled.';
  return `Microsoft sign-in failed: ${description || error}`;
}

/**
 * Sign in in a popup and return an access token. Call it straight from a click: the popup is
 * opened before anything else so the browser doesn't block it.
 */
export async function signIn(clientId: string, signal: AbortSignal, access: Access = 'read'): Promise<string> {
  const popup = window.open('about:blank', 'ms-signin', 'popup,width=500,height=680');
  if (!popup) throw new SignInError('The sign-in window was blocked. Allow pop-ups for this app and try again.');
  try {
    const verifier = b64uEncode(randomBytes(32));
    const challenge = b64uEncode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const state = b64uEncode(randomBytes(16));
    const answer = waitForAnswer(state, signal);
    popup.location.href =
      `${AUTHORITY}/authorize?` +
      new URLSearchParams({
        client_id: clientId,
        response_type: 'code',
        redirect_uri: redirectUri(),
        response_mode: 'query',
        scope: scopeFor(access),
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
      });
    const { code } = await answer;

    const res = await fetch(`${AUTHORITY}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri(),
        code_verifier: verifier,
        scope: scopeFor(access),
      }),
      signal,
    });
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
    if (!res.ok || !body.access_token) throw new SignInError(explain(body.error ?? `HTTP ${res.status}`, body.error_description ?? ''));
    return body.access_token;
  } catch (e) {
    if (!popup.closed) popup.close();
    throw e;
  }
}

/** The popup's answer for this sign-in (matched by `state`, so a stale window can't answer). */
function waitForAnswer(state: string, signal: AbortSignal): Promise<{ code: string }> {
  return new Promise((resolve, reject) => {
    const channel = new BroadcastChannel('ms-signin');
    // a sign-in left open for this long is abandoned; the user can start again
    const timer = setTimeout(() => done(new SignInError('Sign-in took too long. Please try again.')), 10 * 60_000);
    const done = (err: Error | null, code?: string) => {
      clearTimeout(timer);
      channel.close();
      signal.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve({ code: code! });
    };
    const onAbort = () => done(new DOMException('Cancelled', 'AbortError'));
    signal.addEventListener('abort', onAbort);
    channel.onmessage = (e: MessageEvent) => {
      const d = e.data as { state?: string; code?: string; error?: string; description?: string };
      if (d?.state !== state) return;
      if (d.code) done(null, d.code);
      else done(new SignInError(explain(d.error ?? 'unknown_error', d.description ?? '')));
    };
  });
}

// ---------- reading ----------

export class TokenExpiredError extends Error {
  name = 'TokenExpiredError';
  constructor() {
    super('The Microsoft sign-in has expired. Sign in again to continue; tasks already imported are skipped.');
  }
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), reject(new DOMException('Cancelled', 'AbortError'))), { once: true });
  });

/** Dates in the device's time zone, so a due date isn't shifted a day. Dropped if Graph refuses it. */
let preferLocalTime = true;

export class GraphClient {
  constructor(
    private token: string,
    private signal: AbortSignal,
  ) {}

  /** GET a Graph URL as JSON, waiting and retrying when Microsoft asks us to slow down. */
  async get<T>(url: string, { refusalIsError = false } = {}): Promise<T> {
    const full = url.startsWith('https://') ? url : GRAPH + url;
    for (let attempt = 0; ; attempt++) {
      const headers: Record<string, string> = { Authorization: `Bearer ${this.token}` };
      if (preferLocalTime) headers.Prefer = `outlook.timezone="${Intl.DateTimeFormat().resolvedOptions().timeZone}"`;
      let res: Response;
      try {
        res = await fetch(full, { headers, signal: this.signal });
      } catch (e) {
        if (this.signal.aborted) throw e;
        // a refused Prefer header shows up as a network error; times then come in UTC (handled)
        if (preferLocalTime) {
          preferLocalTime = false;
          continue;
        }
        if (attempt < 3) {
          await sleep(2000 * (attempt + 1), this.signal);
          continue;
        }
        throw new Error("Couldn't reach Microsoft. Check the connection and try again; tasks already imported are skipped.");
      }
      if (res.ok) return (await res.json()) as T;
      if (res.status === 401) {
        if (refusalIsError) throw new GraphError(401, 'Unauthorized');
        throw new TokenExpiredError();
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 6) {
        const wait = Number(res.headers.get('Retry-After'));
        await sleep((Number.isFinite(wait) && wait > 0 ? Math.min(wait, 120) : 2 ** attempt) * 1000, this.signal);
        continue;
      }
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new GraphError(res.status, body.error?.message ?? `Microsoft answered ${res.status}`);
    }
  }

  /** Every page of a collection. */
  async all<T>(url: string, opts: { refusalIsError?: boolean } = {}): Promise<T[]> {
    const out: T[] = [];
    let next: string | undefined = url;
    while (next) {
      const page: { value?: T[]; '@odata.nextLink'?: string } = await this.get(next, opts);
      out.push(...(page.value ?? []));
      next = page['@odata.nextLink'];
    }
    return out;
  }

  /**
   * Every list. On personal accounts Microsoft's plain list request can silently return only some
   * of them (a known bug); the delta request returns the full set, so both are asked and merged.
   */
  async lists(): Promise<GraphList[]> {
    const plain = await this.all<GraphList>('/me/todo/lists');
    let delta: (GraphList & { '@removed'?: unknown })[] = [];
    try {
      delta = await this.all('/me/todo/lists/delta');
    } catch (e) {
      if (!(e instanceof GraphError)) throw e; // not offered: the plain answer is all there is
    }
    const byId = new Map(plain.map((l) => [l.id, l]));
    for (const l of delta) if (!l['@removed'] && l.id && l.displayName !== undefined && !byId.has(l.id)) byId.set(l.id, l);
    return [...byId.values()];
  }

  /** A list's tasks with their steps and links. Falls back to asking per task if expanding is refused. */
  async tasks(listId: string): Promise<GraphTask[]> {
    const base = `/me/todo/lists/${encodeURIComponent(listId)}/tasks`;
    try {
      return await this.all<GraphTask>(`${base}?$top=100&$expand=checklistItems,linkedResources`);
    } catch (e) {
      if (!(e instanceof GraphError) || e.status !== 400) throw e;
    }
    const tasks = await this.all<GraphTask>(`${base}?$top=100`);
    for (const t of tasks) {
      const one = `${base}/${encodeURIComponent(t.id)}`;
      t.checklistItems = await this.all(`${one}/checklistItems`);
      t.linkedResources = await this.all(`${one}/linkedResources`);
    }
    return tasks;
  }

  /**
   * A task's attached files, with their contents. When Microsoft refuses (see Access), the beta
   * version of the same request is tried; if that is refused too, AttachmentsRefusedError, unless
   * the sign-in itself has expired.
   */
  async attachments(listId: string, taskId: string): Promise<File[]> {
    const path = `/me/todo/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}/attachments`;
    let root = this.filesRoot;
    let items: { id: string }[] | undefined;
    for (const candidate of root ? [root] : [GRAPH, GRAPH_BETA]) {
      try {
        items = await this.all<{ id: string }>(candidate + path, { refusalIsError: true });
        root = candidate;
        break;
      } catch (e) {
        if (!(e instanceof GraphError && e.status === 401)) throw e;
      }
    }
    if (!items || !root) {
      // refused everywhere: an expired sign-in, or Microsoft's attachment bug?
      await this.get('/me/todo/lists?$top=1');
      throw new AttachmentsRefusedError();
    }
    this.filesRoot = root;
    const files: File[] = [];
    for (const item of items) {
      const a = await this.get<{ name?: string; contentType?: string; contentBytes?: string }>(
        `${root}${path}/${encodeURIComponent(item.id)}`,
      );
      if (!a.contentBytes) continue;
      const bin = atob(a.contentBytes);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      files.push(new File([bytes], a.name || 'attachment', { type: a.contentType || 'application/octet-stream' }));
    }
    return files;
  }

  /** Which Graph version answered attachment requests (so later tasks don't retry the other). */
  private filesRoot: string | null = null;
}

/** Microsoft refused to hand over attachments although the sign-in works for everything else. */
export class AttachmentsRefusedError extends Error {
  name = 'AttachmentsRefusedError';
  constructor() {
    super(
      "Microsoft refused to share the attachments. This is a known Microsoft problem with read-only access on personal accounts. Sign in again allowing changes to try again, or import without attachments.",
    );
  }
}

export class GraphError extends Error {
  name = 'GraphError';
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
