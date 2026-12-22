import { describe, expect, it } from 'vitest';
import { b64uDecode, b64uEncode, concat, encryptPush, messageKeys, MAX_PUSH_PLAINTEXT } from './webpush';

// RFC 8291, Appendix A
const RFC = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  ecdhSecret: 'kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs',
  cek: 'oIhVW04MRdy2XN9CiKLxTg',
  nonce: '4h_95klXJ5E_qnoN',
  header:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
};

/** An ECDH private key from its raw scalar and public point. */
function importPrivate(d: string, publicKey: string) {
  const pub = b64uDecode(publicKey);
  const jwk = { kty: 'EC', crv: 'P-256', d, x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33, 65)) };
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
}

/** What the receiving browser does: undo encryptPush with the subscription's private key. */
async function decryptAsBrowser(body: Uint8Array<ArrayBuffer>, uaPrivate: CryptoKey, uaPublic: string, auth: string) {
  const salt = body.slice(0, 16);
  const idLen = body[20];
  const asPublic = body.slice(21, 21 + idLen);
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, uaPrivate, 256));
  const { cek, nonce } = await messageKeys(ecdh, b64uDecode(auth), b64uDecode(uaPublic), asPublic, salt);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const padded = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, body.slice(21 + idLen)));
  expect(padded[padded.length - 1]).toBe(2); // last-record delimiter
  return {
    text: new TextDecoder().decode(padded.slice(0, -1)),
    recordSize: new DataView(body.buffer, body.byteOffset).getUint32(16),
  };
}

describe('Web Push encryption (RFC 8291)', () => {
  it('derives the RFC example key and nonce', async () => {
    const asKey = await importPrivate(RFC.asPrivate, RFC.asPublic);
    const uaKey = await crypto.subtle.importKey('raw', b64uDecode(RFC.uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asKey, 256));
    expect(b64uEncode(ecdh)).toBe(RFC.ecdhSecret);

    const { cek, nonce } = await messageKeys(ecdh, b64uDecode(RFC.auth), b64uDecode(RFC.uaPublic), b64uDecode(RFC.asPublic), b64uDecode(RFC.salt));
    expect(b64uEncode(cek)).toBe(RFC.cek);
    expect(b64uEncode(nonce)).toBe(RFC.nonce);
  });

  it('decrypts the RFC example message', async () => {
    const body = concat(b64uDecode(RFC.header), b64uDecode(RFC.ciphertext));
    const ua = await importPrivate(RFC.uaPrivate, RFC.uaPublic);
    const { text, recordSize } = await decryptAsBrowser(body, ua, RFC.uaPublic, RFC.auth);
    expect(text).toBe(new TextDecoder().decode(b64uDecode(RFC.plaintext)));
    expect(recordSize).toBe(4096);
  });

  it('encrypts a message that only the subscribed browser can read', async () => {
    const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const uaPublic = b64uEncode(new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey)));
    const auth = b64uEncode(crypto.getRandomValues(new Uint8Array(16)));
    const message = JSON.stringify({ title: 'Pay rent ✓', body: 'Due now' });

    const body = await encryptPush(new TextEncoder().encode(message), uaPublic, auth);
    expect(new TextDecoder().decode(body).includes('Pay rent')).toBe(false);
    expect((await decryptAsBrowser(body, ua.privateKey, uaPublic, auth)).text).toBe(message);

    // a fresh key and salt every time
    const again = await encryptPush(new TextEncoder().encode(message), uaPublic, auth);
    expect(b64uEncode(again)).not.toBe(b64uEncode(body));

    // another browser's keys can't read it
    const other = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    await expect(decryptAsBrowser(body, other.privateKey, uaPublic, auth)).rejects.toThrow();
  });

  it('refuses oversized messages and malformed keys', async () => {
    const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const uaPublic = b64uEncode(new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey)));
    const auth = b64uEncode(new Uint8Array(16));
    await expect(encryptPush(new Uint8Array(MAX_PUSH_PLAINTEXT + 1), uaPublic, auth)).rejects.toThrow('too long');
    await expect(encryptPush(new Uint8Array(1), uaPublic.slice(0, 20), auth)).rejects.toThrow('Invalid');
  });
});
