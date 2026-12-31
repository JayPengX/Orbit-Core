// ---- mcp.js: the door to a person's Orbit Pass for the AI apps they use (Jay 12-18) ----
//
// Jay: "你其實可以直接開門給自己" (Claude runs Orbit: let it in to their own data, to handle their
// everyday needs), then "開放給大家，放在Orbit Pass的選項" and "開放接給所有外部來源": any
// person with a Pass, from any app that speaks MCP (the Model Context Protocol: Claude's
// custom connectors, and others'). A remote MCP server at api.<DOMAIN>/mcp, behind OAuth 2.1,
// so a person adds it in their app (the Pass's 接到 AI 助理 row says how) and that app reads
// and changes that one account's app data, nothing else.
//
// The door, as a client walks it:
//   GET  /.well-known/oauth-protected-resource   where to sign in (RFC 9728)
//   GET  /.well-known/oauth-authorization-server the sign-in's addresses (RFC 8414)
//   POST /mcp/register    the app registers itself (RFC 7591). The client id is signed,
//                         nothing stored. Its return address must be https, a computer's
//                         own loopback, or an app's own scheme (RFC 8252): never a page
//                         script, a file, or plain http to another machine.
//   GET  /mcp/authorize   → the Pass's own page, orbit.<DOMAIN>/mcp/ (site/mcp/), with
//                         the ask signed (`mrq`, 15 minutes): the app's name as it gave
//                         it, and where it sends the person back, shown before 允許
//   POST /mcp/approve     that page's 允許: the person signed in there (the kit's
//                         sign-in: a passkey or the pass) and proved now (eco.js
//                         `proven`: Face ID or the pass, 15 minutes) → a one-time
//                         code (D1 `eco-pairs`, `mcp-…`, 5 minutes, deleted when used)
//   POST /mcp/token       the code (with PKCE, S256 only) → an access token (`mca`,
//                         1 hour) and a refresh token (`mcr`, 60 days, renewed on use)
//   POST /mcp             JSON-RPC: initialize, tools/list, tools/call, prompts/list, prompts/get (Bearer `mca`)
//   GET  /mcp             in a browser: a page of what it is and what to ask (mcp/page.js); else 405
//
// Every token names the account and its token generation (eco.js `gen`), so
// 登出所有裝置 and a new pass cut every connected app off too, and it is added again.
// `MCP=off` (a Worker var) closes the door for everyone at once.
//
// What an app can do (TOOLS): see which apps hold data, read an app's data (its
// locked copy opened with the account's vault, eco.js openText, as the owner's own
// data request is: docs/PRIVACY.md), change it (a JSON merge patch, sealed again in
// the app's own packed form, over the version it read only), and list or put back
// earlier versions (doc-store.js history), so every change can be undone.
// Each app also has tools of its own, named for what a person does in it (mcp-apps.js: 記一筆,
// 新增待辦, 釘選地點…); Securities' (play money, Jay 12-18: "證券開放改反正那是模擬資金") places,
// cancels and watches through the app's own rules, the Worker still counting its money (stock-check.js).

import { tokenSecret, signToken, readToken, sessionLimited } from './orbit-token.js';
import { ECO_APPS, WALLET_COLLECTION, PAIR_COLLECTION, parseWallet, gen, isSealed, openText, sealText, vaultOfAccount, proven, savable } from './eco.js';
import { unpack, classNamed } from './privacy-mail.js';
import { makeAppTools } from './mcp-apps.js';
import { orbitTools, PROMPTS, promptOf } from './mcp/orbit.js';
import { doorPage } from './mcp/page.js';
import { INSTRUCTIONS, GUIDE } from './mcp/guide.js';
import { isAllowedOrigin } from './http.js';
import { DOMAIN } from './kit/domain.mjs';
import { BRANDS } from './kit/brand.mjs';

export const ISSUER = `https://api.${DOMAIN}`;
export const RESOURCE = `${ISSUER}/mcp`;
export const APPROVE_PAGE = `https://orbit.${DOMAIN}/app/mcp/`;
// The address people add, for good (Jay 12-18: "在開發版使用這個功能的人也可以無縫接入正式版"):
// mcp.<domain>, the door at its root. 開發版's server (dev-mcp-worker.js) answers it now; going
// live points the same name at the proxy. Both read one D1 with one secret, and no token, code or
// client names the server that made it, so whoever connected keeps working across the switch.
export const MCP_HOST = `mcp.${DOMAIN}`;
const MCP_ORIGIN = `https://${MCP_HOST}`;
const hostOf = request => new URL(request.url).hostname;
// Its own name answers as itself; elsewhere the server's own address (a var) or production's api.
const issuerOf = (env, request) => (request && hostOf(request) === MCP_HOST ? MCP_ORIGIN : env?.MCP_ORIGIN || ISSUER);
const pageOf = env => env?.MCP_APPROVE || APPROVE_PAGE;
// The MCP's versions with a handshake (initialize), newest first; and the one without (2026-07-28):
// each ask names its version itself (params._meta), and server/discover says what the server is.
export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const MODERN = '2026-07-28';
const VERSION_KEY = 'io.modelcontextprotocol/protocolVersion';
export const ASK_MS = 15 * 60_000;
export const CODE_MS = 5 * 60_000;
export const ACCESS_MS = 3_600_000;
export const REFRESH_MS = 60 * 86_400_000;
const CLIENT_MS = 10 * 365 * 86_400_000;
// What a tool's answer carries at most (the app reads more with `path`).
export const READ_MAX = 60_000;
// Securities' account, kept unsealed (the Worker counts its money: stock-check.js) and changed
// only through its own tools (securities_order, securities_cancel, securities_watch), never by a
// patch: an order is the kit's placeOrder or nothing. (Put back like any app's: orbit_restore.)
export const READ_ONLY = new Set(['stock']);
const UNSEALED = new Set(['stock']);
// Limits, as the rest of the Pass counts them (Jay 12-18: "限流應該就夠保護了，我原本的app應該就有限流"):
// eco.js's own, an hour a network (worker.js rateLimitResponse, an IPv6 /64 one network) where no one is
// signed in yet, a minute an account (orbit-token.js sessionLimited) where someone is. No account is
// ever locked: a guessed pass is a sign-in's try, ECO_LIMITS.login (30) an hour a network (eco.js proven).
//   register    20 an hour a network (a new pass's own, ECO_LIMITS.create)
//   authorize   120 an hour a network      token   120 an hour a network (an app renews hourly)
//   approve     10 a minute a session, and the pass's tries as above
//   calls       60 a minute an account, each call in a batch counted; a batch at most 20
//   changes     20 a minute an account (a loop of writes stops before it can bury the versions kept)
export const MCP_LIMITS = { register: 20, authorize: 120, token: 120 };
const CALLS_A_MINUTE = 60;
const BATCH_MAX = 20;
const WRITES_A_MINUTE = 20;

// ---- Where a client may be sent back to ------------------------------------------
// Any app (Jay 12-18: "開放接給所有外部來源"), so the code goes only where OAuth for apps
// allows (RFC 8252, the OAuth 2.1 draft): an https address, a computer's own loopback
// (a desktop app or a tool on it), or an app's own scheme, named as a reversed domain
// (com.example.app:/…) or one of the editors' own. Never javascript:, data:, file:, or
// plain http to another machine; never an address with a name and password in it.
const APP_SCHEMES = new Set(['cursor:', 'vscode:', 'vscode-insiders:', 'windsurf:', 'zed:']);
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
// Claude's own callbacks: the one name the approval page vouches for (others are as the app says).
// Return addresses, not hosts Orbit calls (so no row in kit/sources.mjs).
const KNOWN = new Map(['claude.ai', 'claude.com'].map(h => [`https://${h}/api/mcp/auth_callback`, 'Claude']));
export function redirectAllowed(uri) {
  if (typeof uri !== 'string' || uri.length > 300 || /[\s<>"]/.test(uri)) return false;
  try {
    const u = new URL(uri);
    if (u.username || u.password || u.hash) return false;
    if (u.protocol === 'https:') return Boolean(u.hostname) && !LOOPBACK.has(u.hostname);
    if (u.protocol === 'http:') return LOOPBACK.has(u.hostname);
    return APP_SCHEMES.has(u.protocol) || /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+:$/.test(u.protocol);
  } catch {
    return false;
  }
}
// What the approval page shows as where the person is sent back: the site, or the app's scheme.
export function redirectShown(uri) {
  try {
    const u = new URL(uri);
    if (u.protocol === 'https:') return u.hostname;
    if (u.protocol === 'http:') return T_LOCAL;
    return u.protocol.slice(0, -1);
  } catch {
    return '';
  }
}
const T_LOCAL = 'this computer';

// ---- Small helpers ---------------------------------------------------------------
const enc = new TextEncoder();
const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha256u = async text => b64u(await crypto.subtle.digest('SHA-256', enc.encode(text)));
const randomId = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const str = (v, max) => (typeof v === 'string' && v.length <= max ? v : '');
const answer = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const oauthError = (error, description, status = 400, headers = {}) => answer({ error, error_description: description }, status, headers);
const withQuery = (uri, params) => {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  return u.toString();
};
// A form (the token endpoint's usual body) or JSON.
async function formOf(request) {
  const type = request.headers.get('Content-Type') || '';
  const text = await request.text().catch(() => '');
  if (text.length > 8_000) return {};
  if (type.includes('application/json')) {
    try {
      const v = JSON.parse(text);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(text));
}
async function jsonOf(request, max = 2_000_000) {
  const text = await request.text().catch(() => '');
  if (!text || text.length > max) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
async function walletOf(env, deps, docId) {
  const doc = await deps.fsGet(env, WALLET_COLLECTION, docId);
  return doc.exists ? parseWallet(doc.payload) : null;
}

// ---- The metadata ----------------------------------------------------------------
export const resourceMeta = (issuer = ISSUER) => ({ resource: issuer === MCP_ORIGIN ? issuer : `${issuer}/mcp`, authorization_servers: [issuer], bearer_methods_supported: ['header'], scopes_supported: ['orbit'], resource_name: 'Orbit Pass' });
export const serverMeta = (issuer = ISSUER) => ({
  issuer,
  authorization_endpoint: `${issuer}/mcp/authorize`,
  token_endpoint: `${issuer}/mcp/token`,
  registration_endpoint: `${issuer}/mcp/register`,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  scopes_supported: ['orbit']
});
const needSignIn = (headers, issuer = ISSUER) => new Response(JSON.stringify({ error: 'invalid_token' }), { status: 401, headers: { ...headers, 'Content-Type': 'application/json', 'WWW-Authenticate': `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource"` } });

// ---- The handler -----------------------------------------------------------------
// The paths this file answers (worker.js routes them here).
export const isMcpPath = (path, host = '') => host === MCP_HOST || path === '/mcp' || path.startsWith('/mcp/') || path.startsWith('/.well-known/oauth-');

// deps: eco.js's (fsGet, fsWrite, fsDelete, store, rateLimitResponse, now).
export async function handleMcp(request, env, headers, ip, deps) {
  let path = new URL(request.url).pathname.replace(/\/+$/, '');
  // (At mcp.<domain> the door is the root: https://mcp.<domain> is the address people add.)
  if (path === '' && hostOf(request) === MCP_HOST) path = '/mcp';
  if (env.MCP === 'off') return answer({ error: 'off' }, 503, headers);
  // (An app's servers and a page of another site read these: no session, nothing of anyone's.)
  const open = { ...headers, 'Access-Control-Allow-Origin': '*' };
  if (path.startsWith('/.well-known/oauth-protected-resource')) return answer(resourceMeta(issuerOf(env, request)), 200, open);
  if (path.startsWith('/.well-known/oauth-authorization-server') || path.startsWith('/.well-known/openid-configuration')) return answer(serverMeta(issuerOf(env, request)), 200, open);
  if (path.startsWith('/.well-known/')) return answer({ error: 'not_found' }, 404, open);
  const secret = await tokenSecret(env);
  if (!secret) return answer({ error: 'off' }, 503, headers);
  // (An hour a network, before anything is read: eco.js's own counter, MCP_LIMITS.)
  const kind = { '/mcp/register': 'register', '/mcp/authorize': 'authorize', '/mcp/token': 'token' }[path];
  if (kind && deps.rateLimitResponse) {
    const hit = await deps.rateLimitResponse(env, ip, `mcp:${kind}`, MCP_LIMITS[kind], kind === 'authorize' ? headers : open, request);
    if (hit) return hit;
  }
  if (path === '/mcp/register' && request.method === 'POST') return register(request, open, secret, deps);
  if (path === '/mcp/authorize' && request.method === 'GET') return authorize(request, env, headers, secret, deps);
  if (path === '/mcp/approve' && request.method === 'POST') return approve(request, env, headers, ip, secret, deps);
  if (path === '/mcp/token' && request.method === 'POST') return token(request, env, open, secret, deps);
  if (path === '/mcp' && request.method === 'POST') return rpc(request, env, headers, secret, deps);
  // (A person who opens the address in a browser: what it is, what to ask, how to add it.)
  if (path === '/mcp' && request.method === 'GET' && /text\/html/.test(request.headers.get('Accept') || '')) return doorPage(issuerOf(env, request) === MCP_ORIGIN ? MCP_ORIGIN : `${issuerOf(env, request)}/mcp`);
  if (path === '/mcp') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
  return answer({ error: 'not_found' }, 404, headers);
}

// POST /mcp/register { redirect_uris, client_name } → a signed client id.
async function register(request, headers, secret, deps) {
  const body = await jsonOf(request, 8_000);
  const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 5 || !uris.every(redirectAllowed)) return oauthError('invalid_redirect_uri', 'A return address must be https, this computer\'s loopback, or an app\'s own scheme.', 400, headers);
  const name = (str(body.client_name, 200) || 'An app').replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, 60);
  const now = deps.now();
  const clientId = await signToken(secret, { k: 'mcl', r: uris, n: name, e: now + CLIENT_MS });
  return answer({ client_id: clientId, client_id_issued_at: Math.floor(now / 1000), client_name: name, redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }, 201, headers);
}

// GET /mcp/authorize → the Pass's page with the ask signed, or the reason it can't be asked.
async function authorize(request, env, headers, secret, deps) {
  const q = new URL(request.url).searchParams;
  const clientId = q.get('client_id') || '';
  const client = await readToken(secret, clientId, 'mcl', deps.now());
  const redirect = q.get('redirect_uri') || client?.r?.[0] || '';
  // (Never sent back to an address that isn't the client's own: said here instead.)
  if (!client || !client.r.includes(redirect) || !redirectAllowed(redirect)) return oauthError('invalid_request', 'Unknown client or redirect address.', 400, headers);
  const back = params => new Response(null, { status: 302, headers: { ...headers, Location: withQuery(redirect, { ...params, state: q.get('state') || '' }) } });
  if (q.get('response_type') !== 'code') return back({ error: 'unsupported_response_type' });
  const challenge = q.get('code_challenge') || '';
  if (q.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) return back({ error: 'invalid_request', error_description: 'PKCE (S256) is required.' });
  const state = q.get('state') || '';
  if (state.length > 400) return back({ error: 'invalid_request' });
  const ask = await signToken(secret, { k: 'mrq', c: await sha256u(clientId), r: redirect, st: state, x: challenge, n: client.n, h: redirectShown(redirect), v: KNOWN.get(redirect) || '', e: deps.now() + ASK_MS });
  return new Response(null, { status: 302, headers: { ...headers, Location: withQuery(pageOf(env), { req: ask }) } });
}

// POST /mcp/approve { req, qt, passcode?, deny? } from site/app/mcp/ (our pages only)
// → { redirect } (the client's callback with a code, or with access_denied).
async function approve(request, env, headers, ip, secret, deps) {
  if (!isAllowedOrigin(request.headers.get('Origin') || '')) return answer({ error: { code: 'FORBIDDEN_ORIGIN' } }, 403, headers);
  const body = await jsonOf(request, 8_000);
  const ask = await readToken(secret, str(body?.req, 1024), 'mrq', deps.now());
  if (!ask) return answer({ error: { code: 'MCP_ASK_EXPIRED' } }, 400, headers);
  if (body.deny === true) return answer({ redirect: withQuery(ask.r, { error: 'access_denied', state: ask.st }) }, 200, headers);
  const c = await readToken(secret, str(body.qt, 4096), 'ses', deps.now());
  const wallet = c && (await walletOf(env, deps, c.d));
  if (!c || !wallet || gen(wallet) !== c.g) return answer({ error: { code: 'ECO_TOKEN_INVALID' } }, 401, headers);
  if (sessionLimited(`mcpa:${c.s}`, 10, 60_000, deps.now())) return answer({ error: { code: 'RATE_LIMITED' } }, 429, headers);
  // Letting an app in is the owner's own act, as a new pass is (Face ID on a passkey, or the pass, within 15 minutes).
  if (!(await proven({ env, deps, headers, request, ip, body }, c))) return answer({ error: { code: 'ECO_PROOF_NEEDED', message: 'ECO_PROOF_NEEDED' } }, 403, headers);
  const code = randomId();
  await deps.fsWrite(env, PAIR_COLLECTION, `mcp-${code}`, JSON.stringify({ d: c.d, g: c.g, c: ask.c, r: ask.r, x: ask.x, exp: deps.now() + CODE_MS }));
  return answer({ redirect: withQuery(ask.r, { code, state: ask.st }), client: ask.v || ask.n || 'An app' }, 200, headers);
}

// POST /mcp/token: the code (PKCE) or a refresh token → a new pair.
async function token(request, env, headers, secret, deps) {
  const f = await formOf(request);
  const now = deps.now();
  const clientHash = f.client_id ? await sha256u(String(f.client_id)) : '';
  let account = null;
  if (f.grant_type === 'authorization_code') {
    const id = `mcp-${str(f.code, 100)}`;
    const doc = /^mcp-[A-Za-z0-9_-]{20,100}$/.test(id) ? await deps.fsGet(env, PAIR_COLLECTION, id) : { exists: false };
    let grant = null;
    try {
      grant = doc.exists ? JSON.parse(doc.payload) : null;
    } catch {}
    // (Used once: gone before it's even checked, so a second try finds nothing.)
    if (doc.exists) await deps.fsDelete(env, PAIR_COLLECTION, id);
    if (!grant || !(grant.exp > now)) return oauthError('invalid_grant', 'The code expired or was used.', 400, headers);
    if (clientHash && clientHash !== grant.c) return oauthError('invalid_grant', 'Another client’s code.', 400, headers);
    if (f.redirect_uri && f.redirect_uri !== grant.r) return oauthError('invalid_grant', 'Another redirect address.', 400, headers);
    if (!f.code_verifier || (await sha256u(String(f.code_verifier))) !== grant.x) return oauthError('invalid_grant', 'PKCE check failed.', 400, headers);
    account = { d: grant.d, g: grant.g, c: grant.c };
  } else if (f.grant_type === 'refresh_token') {
    const r = await readToken(secret, str(f.refresh_token, 1024), 'mcr', now);
    if (!r || (clientHash && clientHash !== r.c)) return oauthError('invalid_grant', 'Sign in again.', 400, headers);
    account = { d: r.d, g: r.g, c: r.c };
  } else return oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token.', 400, headers);
  // (Signed out everywhere, or a new pass, since: the app is out too.)
  const wallet = await walletOf(env, deps, account.d);
  if (!wallet || gen(wallet) !== account.g) return oauthError('invalid_grant', 'Signed out of the Orbit Pass.', 400, headers);
  return answer(
    {
      access_token: await signToken(secret, { k: 'mca', ...account, e: now + ACCESS_MS }),
      token_type: 'Bearer',
      expires_in: ACCESS_MS / 1000,
      refresh_token: await signToken(secret, { k: 'mcr', ...account, e: now + REFRESH_MS }),
      scope: 'orbit'
    },
    200,
    headers
  );
}

// ---- JSON-RPC (the MCP's Streamable HTTP, a JSON answer to each POST) ---------------
// The calls that read or change the account's data: a tool's. Only they read the account (and
// check it still signed in, its generation). The handshake (initialize, its notification,
// tools/list, ping, a method the door doesn't have) is answered on the signed token alone:
// nothing of anyone's in it. Each of its calls waited on the account's read, ~750 ms apiece
// from the AI apps' servers, four before a first tool, 12-23.
export const touchesData = msg => (Array.isArray(msg) ? msg : [msg]).some(m => m?.method === 'tools/call');
async function rpc(request, env, headers, secret, deps) {
  const auth = request.headers.get('Authorization') || '';
  const claims = auth.startsWith('Bearer ') ? await readToken(secret, auth.slice(7).trim(), 'mca', deps.now()) : null;
  if (!claims) return needSignIn(headers, issuerOf(env, request));
  const msg = await jsonOf(request);
  if (msg === undefined) return answer({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400, headers);
  const unfit = misfit(request, msg);
  if (unfit) return answer({ jsonrpc: '2.0', id: msg.id ?? null, error: unfit }, 400, headers);
  const modern = isModern(request, msg);
  const wallet = touchesData(msg) ? await walletOf(env, deps, claims.d) : null;
  if (touchesData(msg) && (!wallet || gen(wallet) !== claims.g)) return needSignIn(headers, issuerOf(env, request));
  const one = async m => {
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return { jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32600, message: 'Invalid request' } };
    // A notification (no id): nothing to answer.
    if (m.id === undefined) return null;
    try {
      const result = await method(m.method, m.params || {}, { env, deps, docId: claims.d, wallet, modern });
      return { jsonrpc: '2.0', id: m.id, result: modern ? { resultType: 'complete', ...result } : result };
    } catch (error) {
      return { jsonrpc: '2.0', id: m.id, error: { code: error.rpc || -32603, message: String(error.message || error).slice(0, 300) } };
    }
  };
  if (Array.isArray(msg) && msg.length > BATCH_MAX) return answer({ jsonrpc: '2.0', id: null, error: { code: -32600, message: `At most ${BATCH_MAX} calls in one batch.` } }, 400, headers);
  // (Each call counts: a batch is as many calls as it holds.)
  let over = false;
  for (let i = 0; i < (Array.isArray(msg) ? Math.max(1, msg.length) : 1); i++) over = sessionLimited(`mcp:${claims.d}`, CALLS_A_MINUTE, 60_000, deps.now()) || over;
  if (over) return answer({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32000, message: 'Too many calls this minute.' } }, 429, headers);
  const out = Array.isArray(msg) ? (await Promise.all(msg.map(one))).filter(Boolean) : await one(msg);
  if (!out || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202, headers });
  return answer(out, modern && out.error?.code === -32601 ? 404 : 200, headers);
}
const versionOf = msg => msg?.params?._meta?.[VERSION_KEY];
const isModern = (request, msg) => !Array.isArray(msg) && (versionOf(msg) === MODERN || msg?.method === 'server/discover' || request.headers.get('MCP-Protocol-Version') === MODERN);
// An ask of the version without a handshake says its version in itself, and its headers say the
// same as its body: what's wrong with one that doesn't, or null.
function misfit(request, msg) {
  const named = versionOf(msg);
  if (named !== undefined && named !== MODERN && !PROTOCOL_VERSIONS.includes(named)) return { code: -32022, message: `Unsupported protocol version: ${str(named, 40)}`, data: { supported: [MODERN, ...PROTOCOL_VERSIONS], requested: str(named, 40) } };
  if (!isModern(request, msg) || msg.id === undefined) return null;
  if (named === undefined) return { code: -32602, message: `params._meta["${VERSION_KEY}"] is needed.` };
  const says = (header, body) => request.headers.has(header) && request.headers.get(header) !== String(body);
  if (says('MCP-Protocol-Version', named) || says('Mcp-Method', msg.method) || (msg.method === 'tools/call' && says('Mcp-Name', msg.params?.name))) return { code: -32020, message: 'The headers don’t match the message.' };
  return null;
}

const rpcError = (code, message) => Object.assign(new Error(message), { rpc: code });

// An answer opens in its app: its own page's link where the tool gives one, else the app.
const linked = (tool, out) => {
  const app = tool.split('_')[0];
  return !GUIDE[app] || !out || typeof out !== 'object' || out.link ? out : { ...out, link: app === 'apply' ? `https://${DOMAIN}/apply/` : `https://orbit.${DOMAIN}/${app}/` };
};
const SERVER = { name: 'orbit-pass', title: 'Orbit', version: '2.0.0', websiteUrl: `https://orbit.${DOMAIN}/` };
const CAPABILITIES = { tools: { listChanged: false }, prompts: { listChanged: false } };
// (The same for everyone, changed only by a deploy: an app may keep them an hour.)
const KEEP = { ttlMs: 3_600_000, cacheScope: 'public' };
async function method(name, params, ctx) {
  if (name === 'server/discover') return { supportedVersions: [MODERN, ...PROTOCOL_VERSIONS], capabilities: CAPABILITIES, instructions: INSTRUCTIONS, ...KEEP, _meta: { 'io.modelcontextprotocol/serverInfo': SERVER } };
  if (name === 'initialize' && !ctx.modern) {
    const asked = params.protocolVersion;
    return { protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0], capabilities: CAPABILITIES, serverInfo: SERVER, instructions: INSTRUCTIONS };
  }
  if (name === 'ping' && !ctx.modern) return {};
  if (name === 'tools/list') return { tools: TOOLS.map(({ run, ...t }) => t), ...(ctx.modern ? KEEP : {}) };
  if (name === 'prompts/list') return { prompts: PROMPTS.map(({ say, ...p }) => p), ...(ctx.modern ? KEEP : {}) };
  if (name === 'prompts/get') {
    try {
      return promptOf(params.name, params.arguments);
    } catch (error) {
      throw rpcError(-32602, error.message);
    }
  }
  if (name === 'tools/call') {
    const tool = TOOLS.find(t => t.name === params.name);
    if (!tool) throw rpcError(-32602, `Unknown tool: ${params.name}`);
    try {
      const out = await tool.run(params.arguments || {}, ctx);
      if (typeof out === 'string') return { content: [{ type: 'text', text: out }] };
      // (`images`: pictures the answer is about, each after its name.)
      const { images = [], ...said } = out || {};
      return { content: [{ type: 'text', text: JSON.stringify(linked(tool.name, said)) }, ...images.flatMap(p => [{ type: 'text', text: p.name }, { type: 'image', data: p.data, mimeType: p.mimeType }])] };
    } catch (error) {
      // A tool's own failure is the tool's answer (the app reads it and can try again), not a protocol error.
      return { content: [{ type: 'text', text: String(error.message || error).slice(0, 500) }], isError: true };
    }
  }
  throw rpcError(-32601, `Method not found: ${name}`);
}

// ---- An app's data: opened, unpacked, packed and sealed again ---------------------
// How an app keeps its data (privacy-mail.js unpack reads every one): Class's
// `[ORBIT]` base91 + raw deflate, gzip in base64 after a mark ('m1:'), JSON after
// a mark ('w1:') or bare JSON. A change is packed back the same way, so the app
// reads it as its own.
export function formatOf(text) {
  if (text == null || text === '') return { kind: 'json', mark: '' };
  if (/^\[ORBIT\][\s\S]*\[\/ORBIT\]$/.test(text)) return { kind: 'orbit' };
  const gz = text.match(/^([a-z]+\d*:)H4sI[A-Za-z0-9+/=\s]+$/);
  if (gz) return { kind: 'gzip', mark: gz[1] };
  const json = text.match(/^([a-z]+\d*:)?[[{]/);
  if (json) return { kind: 'json', mark: json[1] || '' };
  return null;
}
const B91 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&()*+,-./:;<=>?@[]^_`{|}~';
// (Orbit-Class src/editor-backup.js base91Encode, the same alphabet and steps.)
export function base91Encode(bytes) {
  let b = 0;
  let n = 0;
  let out = '';
  for (const byte of bytes) {
    b |= byte << n;
    n += 8;
    if (n > 13) {
      let v = b & 8191;
      if (v > 88) {
        b >>= 13;
        n -= 13;
      } else {
        v = b & 16383;
        b >>= 14;
        n -= 14;
      }
      out += B91[v % 91] + B91[Math.floor(v / 91)];
    }
  }
  if (n > 0) {
    out += B91[b % 91];
    if (n > 7 || b > 90) out += B91[Math.floor(b / 91)];
  }
  return out;
}
const squeeze = async (text, kind) => new Uint8Array(await new Response(new Blob([enc.encode(text)]).stream().pipeThrough(new CompressionStream(kind))).arrayBuffer());
export async function pack(format, value) {
  const json = JSON.stringify(value);
  if (format.kind === 'orbit') return `[ORBIT]${base91Encode(await squeeze(json, 'deflate-raw'))}[/ORBIT]`;
  if (format.kind === 'gzip') {
    const bytes = await squeeze(json, 'gzip');
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `${format.mark}${btoa(bin)}`;
  }
  return `${format.mark}${json}`;
}

// RFC 7386: a JSON merge patch (null takes a key out; anything not an object replaces).
export function mergePatch(target, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const out = target && typeof target === 'object' && !Array.isArray(target) ? { ...target } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else out[k] = mergePatch(out[k], v);
  }
  return out;
}
// A part of a value by JSON Pointer (RFC 6901), or undefined.
export function pointer(value, path) {
  if (!path) return value;
  if (!path.startsWith('/')) return undefined;
  let v = value;
  for (const raw of path.slice(1).split('/')) {
    const k = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (v == null || typeof v !== 'object' || !Object.hasOwn(v, k)) return undefined;
    v = v[k];
  }
  return v;
}

const appName = id => BRANDS[id]?.name || (id === 'apply' ? '大學選系' : id);
function appOf(id) {
  if (!ECO_APPS[id]) throw new Error(`Unknown app "${id}". One of: ${Object.keys(ECO_APPS).join(', ')}.`);
  return ECO_APPS[id];
}
// The app's stored document, opened: { doc, text (null: locked), value }.
async function readApp(ctx, app) {
  const { env, deps, docId, wallet } = ctx;
  const doc = await deps.fsGet(env, appOf(app).collection, docId);
  if (!doc.exists) return { doc, text: '', value: null };
  const text = isSealed(doc.payload) ? await openText(env, wallet.vault, doc.payload) : doc.payload;
  return { doc, text, value: text == null ? null : await unpack(text) };
}
async function sealFor(ctx, text) {
  const v = await vaultOfAccount(ctx.env, ctx.deps, ctx.docId);
  if (!v?.key) throw new Error('This account’s data is locked by its phones only; open any Orbit app once, then try again.');
  return sealText(v.key, v.id, text);
}
async function writeApp(ctx, app, doc, text) {
  const { env, deps, docId } = ctx;
  const { collection, maxPayload } = appOf(app);
  if (sessionLimited(`mcpw:${docId}`, WRITES_A_MINUTE, 60_000, deps.now())) throw new Error(`That’s ${WRITES_A_MINUTE} changes this minute; wait a minute and go on.`);
  const payload = UNSEALED.has(app) ? text : await sealFor(ctx, text);
  if (payload.length > maxPayload) throw new Error(`Too big for ${appName(app)} (${payload.length} of ${maxPayload} characters).`);
  if (!savable(doc, payload)) throw new Error('That would break the app’s data; nothing was saved.');
  try {
    return (await deps.fsWrite(env, collection, docId, payload, doc.exists ? { updateTime: doc.updateTime } : { exists: false }, { why: 'connector' })).updateTime;
  } catch (error) {
    if (error.precondition) throw new Error('The app saved a newer version meanwhile; read it again and redo the change.');
    throw error;
  }
}

// ---- The tools ---------------------------------------------------------------------
const APP_ENUM = Object.keys(ECO_APPS);
const APP_LIST = APP_ENUM.map(id => `${id} (${appName(id)})`).join(', ');
const CORE_TOOLS = [
  {
    name: 'orbit_overview',
    title: 'What’s on the Orbit Pass',
    description: `The signed-in Orbit Pass: its name, and for each app (${APP_LIST}) whether it holds data, its size, when it was saved and last opened, and whether it may be changed here. Use for “what do I have in Orbit”; to learn what Orbit can do, orbit_guide.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run(args, ctx) {
      const apps = [];
      for (const id of APP_ENUM) {
        const doc = await ctx.deps.fsGet(ctx.env, ECO_APPS[id].collection, ctx.docId);
        const seen = ctx.wallet.apps?.[id];
        apps.push({ app: id, name: appName(id), hasData: Boolean(doc.exists), size: doc.exists ? doc.payload.length : 0, savedVersion: doc.exists ? doc.updateTime : null, lastOpened: seen?.last ? new Date(seen.last).toISOString() : null, canChange: true, ...(READ_ONLY.has(id) ? { changeWith: 'securities_* tools' } : {}) });
      }
      return { pass: ctx.wallet.sec?.name || null, apps };
    }
  },
  {
    name: 'orbit_read',
    title: 'Read an app’s data',
    description: 'One app’s data on the Orbit Pass, unlocked and unpacked as JSON. `savedVersion` is what orbit_change needs. Orbit Class (orbit) reads as a named timetable; pass raw: true for the stored shape, which is what a change to it must follow. Long data is cut: read a part with `path` (a JSON Pointer such as /accounts/0).',
    inputSchema: { type: 'object', properties: { app: { type: 'string', enum: APP_ENUM }, path: { type: 'string', description: 'JSON Pointer to one part, e.g. /entries' }, raw: { type: 'boolean', description: 'The stored shape (only differs for orbit, Orbit Class)' } }, required: ['app'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ app, path = '', raw = false }, ctx) {
      const { doc, text, value } = await readApp(ctx, app);
      if (!doc.exists) return { app, name: appName(app), savedVersion: null, data: null, note: 'No data saved yet.' };
      if (text == null) return { app, name: appName(app), savedVersion: doc.updateTime, data: null, note: 'Locked under a vault this account no longer has; it can’t be opened.' };
      const shown = app === 'orbit' && !raw ? classNamed(value) : value;
      const part = pointer(shown, path);
      if (part === undefined) throw new Error(`Nothing at ${path}.`);
      const json = JSON.stringify(part);
      const cut = json.length > READ_MAX;
      return { app, name: appName(app), savedVersion: doc.updateTime, path: path || '/', ...(cut ? { cut: true, note: `Only the first ${READ_MAX} of ${json.length} characters; read a part with path.`, dataText: json.slice(0, READ_MAX) } : { data: part }) };
    }
  },
  {
    name: 'orbit_change',
    title: 'Change an app’s data',
    description: 'Change one app’s data on the Orbit Pass with a JSON merge patch (RFC 7386: keys set, null removes a key, arrays and values replace whole), applied to the stored shape (orbit_read; for Orbit Class with raw: true). Give the savedVersion you read: if the app saved since, nothing changes and you read again. The app opens with the change; it can be undone with orbit_restore. Prefer an app’s own tools (money_add, class_todo_add…) where one fits. Securities (stock) changes only through its securities_* tools.',
    inputSchema: {
      type: 'object',
      properties: {
        app: { type: 'string', enum: APP_ENUM.filter(a => !READ_ONLY.has(a)) },
        savedVersion: { type: 'string', description: 'From orbit_read (empty for an app with no data yet)' },
        patch: { description: 'JSON merge patch of the stored data (an object), or a whole new value' }
      },
      required: ['app', 'savedVersion', 'patch'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    async run({ app, savedVersion, patch }, ctx) {
      if (READ_ONLY.has(app)) throw new Error(`${appName(app)} changes through its own tools: securities_order, securities_cancel, securities_watch.`);
      if (patch === undefined) throw new Error('No patch given.');
      const { doc, text, value } = await readApp(ctx, app);
      if ((doc.exists ? doc.updateTime : '') !== (savedVersion || '')) throw new Error(`The app saved a newer version (${doc.updateTime || 'none'}); read it again and redo the change.`);
      if (text == null) throw new Error('This app’s data is locked and can’t be changed.');
      const format = formatOf(text);
      if (!format) throw new Error('This app keeps its data in a form that can’t be changed here.');
      const next = mergePatch(value, patch);
      const updateTime = await writeApp(ctx, app, doc, await pack(format, next));
      return { app, name: appName(app), savedVersion: updateTime, previousVersion: doc.updateTime || null, note: 'Saved. The app shows it the next time it reads the Pass (at once when opened).' };
    }
  },
  {
    name: 'orbit_history',
    title: 'Earlier versions of an app’s data',
    description: 'The kept earlier versions of one app’s data (newest first): each version’s id, when it was replaced and why (connector: changed through this connector). Put one back with orbit_restore.',
    inputSchema: { type: 'object', properties: { app: { type: 'string', enum: APP_ENUM } }, required: ['app'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ app }, ctx) {
      if (!ctx.deps.store?.versions) throw new Error('Versions aren’t kept here.');
      const list = await ctx.deps.store.versions(ctx.env, ctx.docId, appOf(app).collection);
      return { app, name: appName(app), versions: list.slice(0, 30).map(v => ({ version: v.updated, replacedAt: v.at ? new Date(v.at).toISOString() : null, why: v.why || '', size: v.size })) };
    }
  },
  {
    name: 'orbit_restore',
    title: 'Put back an earlier version',
    description: 'Put back one kept version of an app’s data (from orbit_history), for instance to undo a change. What it replaces is kept too.',
    inputSchema: { type: 'object', properties: { app: { type: 'string', enum: APP_ENUM }, version: { type: 'string', description: 'From orbit_history' } }, required: ['app', 'version'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ app, version }, ctx) {
      if (!ctx.deps.store?.version) throw new Error('Versions aren’t kept here.');
      const old = await ctx.deps.store.version(ctx.env, appOf(app).collection, ctx.docId, str(version, 64));
      if (old == null) throw new Error('No such version.');
      const text = isSealed(old) ? await openText(ctx.env, ctx.wallet.vault, old) : old;
      if (text == null) throw new Error('That version is locked under a vault this account no longer has.');
      const { doc } = await readApp(ctx, app);
      const updateTime = await writeApp(ctx, app, doc, text);
      return { app, name: appName(app), savedVersion: updateTime, note: 'Put back.' };
    }
  }
];
// Every app's own tools beside these (mcp-apps.js), made from this file's readers and writers.
const APP_TOOLS = makeAppTools({ readApp, writeApp, pack, formatOf, appName });
export const TOOLS = [...orbitTools({ tools: () => TOOLS, finders: APP_TOOLS.finders }), ...CORE_TOOLS, ...APP_TOOLS.tools];
