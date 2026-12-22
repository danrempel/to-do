/**
 * The Cloudflare Worker. It serves the app's files (static assets, handled by Cloudflare without
 * running this code) and a small reminder API under /api/push/ for notifications that arrive while
 * the app is closed.
 *
 * Privacy: devices encrypt each reminder message for the receiving browser before sending it here
 * (src/lib/webpush.ts), so this server stores and forwards ciphertext. It learns only when
 * reminders are due, how many there are, and the devices' push addresses. It never sees task
 * content or the vault's keys.
 *
 * Shared lists (/api/share/<id>, see src/lib/sharedList.ts): each holds one list's copy, encrypted
 * on the device with a key made for that share alone, which only the link carries. Reading one
 * needs only its random id (that is what a link opens); this server never has the key.
 *
 * Access: every other request must carry PUSH_SECRET, a Worker secret set in the Cloudflare
 * dashboard and entered once in the app on each device. Without it the API does nothing.
 */
import { DurableObject } from 'cloudflare:workers';
import { b64uDecode, b64uEncode } from '../src/lib/base64url';

export interface Env {
  ASSETS: Fetcher;
  SCHEDULER: DurableObjectNamespace<Scheduler>;
  PUSH_SECRET?: string;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_SUBSCRIPTIONS = 20;
const MAX_REMINDERS = 20_000;
const MAX_MESSAGE = 4096;
const MAX_REQUEST = 2_000_000;
/** A shared list's copy (base64), and how many shares are kept (turned-off ones included). */
const MAX_SHARE = 1_500_000;
const MAX_SHARES = 2000;
/** Push services keep an undelivered message this long (seconds), e.g. while the phone is off. */
const PUSH_TTL = 6 * 3600;
/** A reminder that couldn't be sent for this long is dropped rather than arriving very late. */
const GIVE_UP_AFTER = 6 * 3600_000;
const MAX_TRIES = 6;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(request, url, env);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'server-error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

async function api(request: Request, url: URL, env: Env): Promise<Response> {
  if (!env.PUSH_SECRET || env.PUSH_SECRET.length < 16) throw new HttpError(503, 'not-configured');
  const scheduler = env.SCHEDULER.get(env.SCHEDULER.idFromName('reminders'));
  const { pathname } = url;
  const method = request.method;
  const share = pathname.match(/^\/api\/share\/([A-Za-z0-9_-]{22})$/)?.[1];
  // anyone with a link may fetch its copy: it is ciphertext, and the key is only in the link
  // (none, or turned off, is { data: null } rather than a 404, which browsers log as an error)
  if (share && method === 'GET') return json((await scheduler.getShare(share)) ?? { data: null });
  if (!(await authorized(request, env.PUSH_SECRET))) throw new HttpError(401, 'unauthorized');

  if (share && method === 'PUT') {
    const { ver, data } = (await readJson(request)) as Record<string, unknown>;
    if (!Number.isSafeInteger(ver) || (ver as number) < 0) bad('version');
    if (typeof data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(data) || data.length > MAX_SHARE) bad('data');
    const result = await scheduler.putShare(share, ver as number, data as string);
    if ('error' in result) throw new HttpError(409, result.error);
    return json(result);
  }
  if (share && method === 'DELETE') {
    await scheduler.revokeShare(share);
    return json({ ok: true });
  }

  if (method === 'GET' && pathname === '/api/push/state') return json(await scheduler.state());
  if (method === 'POST' && pathname === '/api/push/subscriptions') {
    const result = await scheduler.subscribe(readSubscription(await readJson(request)), url.origin);
    if ('error' in result) throw new HttpError(409, result.error);
    return json(result);
  }
  const unsubscribe = pathname.match(/^\/api\/push\/subscriptions\/([A-Za-z0-9_-]{1,64})$/);
  if (method === 'DELETE' && unsubscribe) {
    await scheduler.unsubscribe(unsubscribe[1]);
    return json({ ok: true });
  }
  if (method === 'POST' && pathname === '/api/push/reminders') {
    const result = await scheduler.update(readUpdate(await readJson(request)));
    if ('error' in result) throw new HttpError(409, result.error);
    return json(result);
  }
  throw new HttpError(404, 'not-found');
}

async function authorized(request: Request, secret: string): Promise<boolean> {
  const given = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!given) return false;
  // compare digests in constant time, so response timing reveals nothing about the secret
  const digest = async (s: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return crypto.subtle.timingSafeEqual(await digest(given), await digest(secret));
}

async function readJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_REQUEST) throw new HttpError(413, 'too-large');
  const text = await request.text();
  if (text.length > MAX_REQUEST) throw new HttpError(413, 'too-large');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'bad-json');
  }
}

const bad = (what: string): never => {
  throw new HttpError(400, `bad-${what}`);
};

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

function readSubscription(body: unknown): Subscription {
  const { endpoint, p256dh, auth } = (body ?? {}) as Record<string, unknown>;
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return bad('endpoint');
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return bad('endpoint');
  }
  // push services are https; plain http only for a local test server
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) bad('endpoint');
  if (typeof p256dh !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(p256dh)) bad('keys');
  if (typeof auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(auth)) bad('keys');
  return { endpoint, p256dh: p256dh as string, auth: auth as string };
}

export interface Update {
  put: { rid: string; sub: string; at: number; ver: number; body: string }[];
  del: { rid: string; sub: string; ver: number }[];
}

function readUpdate(body: unknown): Update {
  const { put = [], del = [] } = (body ?? {}) as Record<string, unknown>;
  if (!Array.isArray(put) || !Array.isArray(del) || put.length + del.length > 10_000) return bad('update');
  const now = Date.now();
  const ids = (r: Record<string, unknown>) => typeof r.rid === 'string' && ID.test(r.rid) && typeof r.sub === 'string' && ID.test(r.sub);
  const ver = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
  for (const r of put as Record<string, unknown>[]) {
    if (!r || !ids(r) || !ver(r.ver)) bad('reminder');
    if (typeof r.at !== 'number' || !Number.isFinite(r.at) || r.at < now - 86_400_000 || r.at > now + 400 * 86_400_000) bad('time');
    if (typeof r.body !== 'string' || !/^[A-Za-z0-9_-]+$/.test(r.body) || r.body.length > Math.ceil((MAX_MESSAGE * 4) / 3)) bad('message');
  }
  for (const r of del as Record<string, unknown>[]) if (!r || !ids(r) || !ver(r.ver)) bad('reminder');
  return { put, del } as Update;
}

/**
 * One instance holds every subscription and reminder, in its own SQLite storage, and sets an
 * alarm for the next reminder due, so nothing runs in between.
 */
export class Scheduler extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private vapid!: { publicKey: string; privateKey: CryptoKey };
  private tokens = new Map<string, { token: string; until: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS subscriptions (
        id TEXT PRIMARY KEY, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS reminders (
        rid TEXT NOT NULL, sub TEXT NOT NULL, at INTEGER NOT NULL, ver INTEGER NOT NULL, body BLOB NOT NULL,
        tries INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (rid, sub)
      );
      CREATE INDEX IF NOT EXISTS reminders_at ON reminders (at);
      CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, ver INTEGER NOT NULL, data TEXT);
    `);
    void ctx.blockConcurrencyWhile(() => this.loadKeys());
  }

  /**
   * The server's VAPID key pair (RFC 8292), which push services use to check that messages for
   * these subscriptions come from this server. Made on first use and kept in storage.
   */
  private async loadKeys() {
    const saved = this.sql.exec<{ value: string }>("SELECT value FROM config WHERE key = 'vapid'").toArray()[0];
    let stored: { publicKey: string; jwk: JsonWebKey };
    if (saved) stored = JSON.parse(saved.value);
    else {
      const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
      const raw = (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer;
      stored = { publicKey: b64uEncode(new Uint8Array(raw)), jwk: (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey };
      this.sql.exec("INSERT INTO config (key, value) VALUES ('vapid', ?)", JSON.stringify(stored));
    }
    const privateKey = await crypto.subtle.importKey('jwk', stored.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    this.vapid = { publicKey: stored.publicKey, privateKey };
  }

  async state() {
    return {
      publicKey: this.vapid.publicKey,
      subscriptions: this.sql.exec('SELECT id, p256dh, auth FROM subscriptions ORDER BY created').toArray(),
      reminders: this.sql.exec('SELECT rid, sub, at, ver FROM reminders').toArray(),
    };
  }

  async subscribe(sub: Subscription, origin: string): Promise<{ id: string } | { error: string }> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sub.endpoint));
    const id = b64uEncode(new Uint8Array(digest)).slice(0, 22);
    const exists = this.sql.exec('SELECT 1 FROM subscriptions WHERE id = ?', id).toArray().length > 0;
    const count = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM subscriptions').one().n;
    if (!exists && count >= MAX_SUBSCRIPTIONS) return { error: 'too-many-devices' };
    this.sql.exec(
      `INSERT INTO subscriptions (id, endpoint, p256dh, auth, created) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth`,
      id,
      sub.endpoint,
      sub.p256dh,
      sub.auth,
      Date.now(),
    );
    // push services want a contact for the sender: this app's own address
    this.sql.exec("INSERT OR REPLACE INTO config (key, value) VALUES ('subject', ?)", origin);
    return { id };
  }

  async unsubscribe(id: string) {
    this.sql.exec('DELETE FROM reminders WHERE sub = ?', id);
    this.sql.exec('DELETE FROM subscriptions WHERE id = ?', id);
    await this.schedule();
  }

  async update({ put, del }: Update): Promise<{ ok: true; put: number; del: number } | { error: string }> {
    const known = new Set(this.sql.exec<{ id: string }>('SELECT id FROM subscriptions').toArray().map((r) => r.id));
    const count = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM reminders').one().n;
    if (count + put.length > MAX_REMINDERS) return { error: 'too-many-reminders' };
    let puts = 0;
    let dels = 0;
    for (const r of put) {
      if (!known.has(r.sub)) continue;
      const body = b64uDecode(r.body);
      if (body.length > MAX_MESSAGE) continue;
      // never replace a reminder made from a newer version of the task (see src/lib/reminderPlan.ts)
      this.sql.exec(
        `INSERT INTO reminders (rid, sub, at, ver, body, tries) VALUES (?, ?, ?, ?, ?, 0)
         ON CONFLICT (rid, sub) DO UPDATE SET at = excluded.at, ver = excluded.ver, body = excluded.body, tries = 0
         WHERE excluded.ver >= reminders.ver`,
        r.rid,
        r.sub,
        r.at,
        r.ver,
        body.buffer,
      );
      puts += this.changes();
    }
    for (const r of del) {
      this.sql.exec('DELETE FROM reminders WHERE rid = ? AND sub = ? AND ver <= ?', r.rid, r.sub, r.ver);
      dels += this.changes();
    }
    await this.schedule();
    return { ok: true, put: puts, del: dels };
  }

  /** A shared list's encrypted copy, or null when there is none or its link was turned off. */
  async getShare(id: string): Promise<{ ver: number; data: string } | null> {
    const row = this.sql.exec<{ ver: number; data: string | null }>('SELECT ver, data FROM shares WHERE id = ?', id).toArray()[0];
    return row?.data ? { ver: row.ver, data: row.data } : null;
  }

  /**
   * Store a newer copy of a shared list. A turned-off share stays off (a device that hasn't heard
   * yet can't bring it back), and an older copy never replaces a newer one.
   */
  async putShare(id: string, ver: number, data: string): Promise<{ ok: true; stored: number } | { error: string }> {
    const row = this.sql.exec<{ data: string | null }>('SELECT data FROM shares WHERE id = ?', id).toArray()[0];
    if (row && row.data === null) return { error: 'turned-off' };
    if (!row && this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM shares').one().n >= MAX_SHARES) return { error: 'too-many-shares' };
    this.sql.exec(
      `INSERT INTO shares (id, ver, data) VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET ver = excluded.ver, data = excluded.data WHERE excluded.ver >= shares.ver`,
      id,
      ver,
      data,
    );
    return { ok: true, stored: this.changes() };
  }

  /** Turn a link off for good: the copy is deleted, and its id is kept so it can't come back. */
  async revokeShare(id: string) {
    this.sql.exec('INSERT INTO shares (id, ver, data) VALUES (?, ?, NULL) ON CONFLICT (id) DO UPDATE SET data = NULL', id, Date.now());
  }

  /** Rows changed by the last statement (rowsWritten would also count index updates). */
  private changes(): number {
    return this.sql.exec<{ n: number }>('SELECT changes() AS n').one().n;
  }

  /** Wake up when the next reminder is due. */
  private async schedule() {
    const next = this.sql.exec<{ at: number | null }>('SELECT MIN(at) AS at FROM reminders').one().at;
    if (next === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(next, Date.now()));
  }

  async alarm() {
    const now = Date.now();
    this.sql.exec('DELETE FROM reminders WHERE sub NOT IN (SELECT id FROM subscriptions)');
    const due = this.sql
      .exec<{ rid: string; sub: string; at: number; body: ArrayBuffer; tries: number; endpoint: string }>(
        `SELECT r.rid, r.sub, r.at, r.body, r.tries, s.endpoint FROM reminders r
         JOIN subscriptions s ON s.id = r.sub WHERE r.at <= ? ORDER BY r.at LIMIT 200`,
        now + 1000,
      )
      .toArray();

    for (const r of due) {
      const done = () => this.sql.exec('DELETE FROM reminders WHERE rid = ? AND sub = ? AND at = ?', r.rid, r.sub, r.at);
      if (now - r.at > GIVE_UP_AFTER) {
        done();
        continue;
      }
      let status = 0;
      try {
        status = (await this.send(r.endpoint, r.body)).status;
      } catch (e) {
        console.warn('push failed', e);
      }
      if (status === 404 || status === 410) {
        // the browser dropped this subscription (app uninstalled, permission removed)
        this.sql.exec('DELETE FROM reminders WHERE sub = ?', r.sub);
        this.sql.exec('DELETE FROM subscriptions WHERE id = ?', r.sub);
      } else if ((status >= 200 && status < 300) || (status >= 400 && status < 500 && status !== 429) || r.tries + 1 >= MAX_TRIES) {
        if (status < 200 || status >= 300) console.warn('push not delivered', status);
        done();
      } else {
        // the push service is busy or unreachable: try again in 1, 2, 4… minutes
        this.sql.exec(
          'UPDATE reminders SET tries = tries + 1, at = ? WHERE rid = ? AND sub = ? AND at = ?',
          now + 60_000 * 2 ** r.tries,
          r.rid,
          r.sub,
          r.at,
        );
      }
    }
    await this.schedule();
  }

  private async send(endpoint: string, body: ArrayBuffer): Promise<Response> {
    const token = await this.token(new URL(endpoint).origin);
    return fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `vapid t=${token}, k=${this.vapid.publicKey}`,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(PUSH_TTL),
        Urgency: 'high',
      },
      body,
    });
  }

  /** A signed VAPID token (an ES256 JWT) for one push service, reused for an hour. */
  private async token(audience: string): Promise<string> {
    const cached = this.tokens.get(audience);
    if (cached && cached.until > Date.now()) return cached.token;
    const subject = this.sql.exec<{ value: string }>("SELECT value FROM config WHERE key = 'subject'").toArray()[0]?.value;
    const part = (o: object) => b64uEncode(new TextEncoder().encode(JSON.stringify(o)));
    const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
      aud: audience,
      exp: Math.floor(Date.now() / 1000) + 12 * 3600,
      sub: subject?.startsWith('https:') ? subject : 'mailto:reminders@example.invalid',
    })}`;
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, this.vapid.privateKey, new TextEncoder().encode(unsigned));
    const token = `${unsigned}.${b64uEncode(new Uint8Array(signature))}`;
    this.tokens.set(audience, { token, until: Date.now() + 3600_000 });
    return token;
  }
}
