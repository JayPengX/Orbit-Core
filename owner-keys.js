// ---- owner-keys.js ----
// Jay's way into the panel and the mailbox without typing the key: a passkey (Face ID) of each site's
// own (Jay 12-29). The key is pasted once on a device, a passkey made with it, and from then on the
// sign-in is one tap, traded for the same `adm` token as the key is (eco-admin.js).
//
// Never mixed with the apps' passkeys: each site's RP ID is its own host (admin.<domain>, mail.<domain>;
// the apps' is the bare domain, passkey.js), so a page of the apps can't ask for one, and one made on a
// site signs in only there. Kept apart from every account too: D1 `orbit-config/owner-keys`
// { user, keys: [{ id, alg, jwk, n, rp, h, via, on, t, used }], spent: [[nonce, until]] }.
// `h`: the admin key it was made with; a new admin key leaves every passkey made before it worthless.
//
//   POST /eco { op: 'admin', action: 'owner-key-begin' }                 a sign-in challenge (5 min), no sign-in needed
//   POST /eco { op: 'admin', action: 'owner-key-login', challenge, credential }    → { token, exp }
//   … { token: <the key itself>, action: 'owner-key-add-begin' }         a challenge to make one: never by a kept sign-in
//   … { token: <the key itself>, action: 'owner-key-add', challenge, credential, device }
//   … { token, action: 'owner-keys' } · { token, action: 'owner-key-remove', id }
import { verifyRegistration, verifyAssertion, b64url, PROVIDERS } from './webauthn.js';
import { seal, unseal } from './orbit-token.js';
import { changeDoc, parseDoc } from './doc-store.js';
import { DOMAIN } from './kit/domain.mjs';

export const OWNER_DOC = ['orbit-config', 'owner-keys'];
export const OWNER_KEYS_MAX = 20;
const MS = 5 * 60_000;
const SITES = [`admin.${DOMAIN}`, `mail.${DOMAIN}`];
const LOCAL = /^http:\/\/localhost(:\d{1,5})?$/;
const DEVICES = new Set(['iPhone', 'iPad', 'Mac', 'Windows', 'Android', 'ChromeOS', 'Linux']);
const str = (v, max) => (typeof v === 'string' && v.length <= max ? v : '');
// The page a passkey was made or used on → its RP ID: the site's own host, or null.
export const ownerRp = env => origin => SITES.find(h => origin === `https://${h}`) || (env.PASSKEY_DEV === 'on' && LOCAL.test(origin) ? 'localhost' : null);

const read = async (env, deps) => parseDoc(await deps.fsGet(env, ...OWNER_DOC)) || { user: '', keys: [], spent: [] };
const summary = keys => keys.map(k => ({ id: k.id, rp: k.rp, via: k.via || '', on: k.on || '', t: k.t, used: k.used || 0 }));
const challengeOf = async (secret, k, now, n) => ({ challenge: await seal(secret, { k, e: now + MS, n }), exp: now + MS });
// A challenge of ours still good (its nonce), or ''.
async function opened(secret, text, k, now) {
  const c = await unseal(secret, str(text, 512));
  return c?.k === k && c.e > now && typeof c.n === 'string' ? c.n : '';
}

// `sign()`: the token a sign-in trades for. `h`: the admin key's tag. `isKey`: asked with the key itself.
export async function ownerKeyOps(action, { env, deps, body, secret, h, isKey, signedIn, sign }) {
  const now = deps.now();
  if (action === 'owner-key-begin') return challengeOf(secret, 'oki', now, deps.generateCode(12));
  if (action === 'owner-key-login') {
    const nonce = await opened(secret, body.challenge, 'oki', now);
    if (!nonce) return { error: 'OWNER_KEY_EXPIRED', status: 410 };
    const cred = body.credential || {};
    const { keys } = await read(env, deps);
    const key = keys.find(k => k.id === str(cred.id, 1400) && k.h === h);
    if (!key) return { error: 'OWNER_KEY_UNKNOWN', status: 404 };
    let used;
    try {
      used = await verifyAssertion({ clientDataJSON: str(cred.clientDataJSON, 6000), authenticatorData: str(cred.authenticatorData, 6000), signature: str(cred.signature, 1200) }, { challenge: body.challenge, origins: o => (ownerRp(env)(o) === key.rp ? key.rp : null), key });
    } catch {
      return { error: 'OWNER_KEY_INVALID', status: 401 };
    }
    // Taken once: its nonce is spent with the count, and a counter that went back is a copy.
    let ok = false;
    const next = await changeDoc(env, deps, ...OWNER_DOC, v => {
      ok = false;
      const k = v?.keys?.find(x => x.id === key.id && x.h === h);
      const spent = (v?.spent || []).filter(([, until]) => until > now);
      if (!k || spent.some(([n]) => n === nonce) || ((k.n || used.signCount) && used.signCount <= (k.n || 0))) return v;
      ok = true;
      return { ...v, spent: [...spent, [nonce, now + MS]], keys: v.keys.map(x => (x === k ? { ...x, n: used.signCount, used: now } : x)) };
    });
    if (!ok || !next) return { error: 'OWNER_KEY_INVALID', status: 401 };
    return sign();
  }
  if (!signedIn) return { error: 'FORBIDDEN', status: 403 };
  if (action === 'owner-keys') return { keys: summary((await read(env, deps)).keys.filter(k => k.h === h)) };
  if (action === 'owner-key-remove') {
    const next = await changeDoc(env, deps, ...OWNER_DOC, v => (v?.keys?.some(k => k.id === body.id) ? { ...v, keys: v.keys.filter(k => k.id !== body.id) } : v));
    return { keys: summary((next?.keys || []).filter(k => k.h === h)) };
  }
  // Making one is the key's alone: a sign-in copied off a tab can't make itself a lasting one.
  if (!isKey) return { error: 'FORBIDDEN', status: 403 };
  if (action === 'owner-key-add-begin') {
    const { user, keys } = await read(env, deps);
    const u = user || b64url(crypto.getRandomValues(new Uint8Array(16)));
    return { ...(await challengeOf(secret, 'oka', now, u)), user: { id: u, name: 'Orbit', displayName: 'Orbit' }, exclude: keys.filter(k => k.h === h).map(k => k.id) };
  }
  if (action === 'owner-key-add') {
    const user = await opened(secret, body.challenge, 'oka', now);
    if (!user) return { error: 'OWNER_KEY_EXPIRED', status: 410 };
    const cred = body.credential || {};
    let made;
    try {
      made = await verifyRegistration({ id: str(cred.id, 1400), clientDataJSON: str(cred.clientDataJSON, 6000), attestationObject: str(cred.attestationObject, 24_000) }, { challenge: body.challenge, origins: ownerRp(env) });
    } catch {
      return { error: 'OWNER_KEY_INVALID', status: 400 };
    }
    const on = DEVICES.has(body.device) ? body.device : '';
    const via = PROVIDERS[made.aaguid] || (made.be && /^[0-]*$/.test(made.aaguid || '') && ['iPhone', 'iPad', 'Mac'].includes(on) ? 'icloud' : '');
    const row = { id: made.id, alg: made.alg, jwk: made.jwk, n: made.signCount, rp: made.rpId, h, via, on, t: now, used: 0 };
    // (Those of an older admin key go as one is added: they sign in to nothing.)
    const next = await changeDoc(env, deps, ...OWNER_DOC, v => ({ user: v?.user || user, spent: v?.spent || [], keys: [...(v?.keys || []).filter(k => k.h === h && k.id !== row.id), row].slice(-OWNER_KEYS_MAX) }));
    if (!next) return { error: 'ECO_BUSY', status: 409 };
    return { keys: summary(next.keys) };
  }
  return { error: 'ECO_UNKNOWN_OP', status: 400 };
}
