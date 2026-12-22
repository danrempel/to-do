/**
 * Web Push message encryption (RFC 8291, "aes128gcm" content coding), done on the device.
 *
 * A browser's push subscription comes with a public key (p256dh) and a secret (auth). Anything
 * encrypted to them can only be read by that browser. The app encrypts each reminder this way
 * before handing it to the reminder server, so neither the server nor the push service (Google's,
 * for Chrome) can read it: they only see when to deliver it.
 *
 * Built from Web Crypto primitives (ECDH P-256, HKDF-SHA-256, AES-128-GCM) as the RFC specifies.
 */

import { b64uDecode } from './base64url';
export { b64uDecode, b64uEncode } from './base64url';

export function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const utf8 = (s: string) => new TextEncoder().encode(s);

export async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/** The content key and nonce for one message (RFC 8291 section 3.4 and RFC 8188 section 2.2). */
export async function messageKeys(
  ecdhSecret: Uint8Array<ArrayBuffer>,
  authSecret: Uint8Array<ArrayBuffer>,
  uaPublic: Uint8Array,
  asPublic: Uint8Array,
  salt: Uint8Array<ArrayBuffer>,
) {
  const ikm = await hkdf(authSecret, ecdhSecret, concat(utf8('WebPush: info\0'), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  return { cek, nonce };
}

const RECORD_SIZE = 4096;
/** Push services accept about 4 KB; leave room for the header and padding. */
export const MAX_PUSH_PLAINTEXT = 3000;

/**
 * Encrypt a message for one push subscription. Returns the request body to send to the push
 * service, with header: salt (16) | record size (4) | key length (1) | sender's public key (65).
 */
export async function encryptPush(plaintext: Uint8Array, p256dh: string, auth: string): Promise<Uint8Array<ArrayBuffer>> {
  if (plaintext.length > MAX_PUSH_PLAINTEXT) throw new Error('Push message too long');
  const uaPublic = b64uDecode(p256dh);
  const authSecret = b64uDecode(auth);
  if (uaPublic.length !== 65 || authSecret.length !== 16) throw new Error('Invalid push subscription keys');

  // a fresh key pair for every message
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const { cek, nonce } = await messageKeys(ecdhSecret, authSecret, uaPublic, asPublic, salt);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // a single record: the message, then the 0x02 delimiter that marks the last record
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(plaintext, new Uint8Array([2]))));

  const header = new Uint8Array(21);
  header.set(salt);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  return concat(header, asPublic, sealed);
}
