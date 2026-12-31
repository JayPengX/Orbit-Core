// The door to a person's Orbit Pass for the apps they use (Jay 12-18, mcp.js): the OAuth sign-in a
// connector walks, and the tools that read and change that one account's data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleEcoRequest, passKey, ECO_APPS, vaultOfAccount, sealText, openText, parseWallet, WALLET_COLLECTION } from '../eco.js';
import { unpack } from '../privacy-mail.js';
import { handleMcp, APPROVE_PAGE, ISSUER, RESOURCE, redirectAllowed, redirectShown, formatOf, pack, mergePatch, pointer } from '../mcp.js';
import { newPass } from './new-pass.mjs';

const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const PAGE_ORIGIN = new URL(APPROVE_PAGE).origin;

function setup() {
  const store = new Map();
  const history = [];
  let clock = 1_800_000_000_000;
  let n = 0;
  let codeN = 0;
  const key = (c, id) => `${c}/${id}`;
  const deps = {
    json: (data, status) => ({ status, data }),
    errorJson: (code, status) => ({ status, data: { error: { code } } }),
    upstreamFailed: error => ({ status: 502, data: { error: { code: 'UPSTREAM_FAILED', message: error.message } } }),
    readJsonBody: req => Promise.resolve(req.body),
    INVALID_BODY: Symbol('bad'),
    rateLimitResponse: async () => null,
    fsGet: async (env, c, id) => {
      const d = store.get(key(c, id));
      return d ? { exists: true, ...d } : { exists: false, payload: '', updateTime: '' };
    },
    fsWrite: async (env, c, id, payload, pre, o = {}) => {
      const had = store.get(key(c, id));
      if (pre?.exists === false && had) throw Object.assign(new Error('exists'), { precondition: true });
      if (pre?.updateTime && had?.updateTime !== pre.updateTime) throw Object.assign(new Error('stale'), { precondition: true });
      if (had) history.unshift({ coll: c, id, updated: had.updateTime, at: clock, why: o.why || '', size: had.payload.length, payload: had.payload });
      const d = { payload, updateTime: `u${++n}` };
      store.set(key(c, id), d);
      return { updateTime: d.updateTime };
    },
    fsDelete: async (env, c, id) => void store.delete(key(c, id)),
    fsList: async (env, c) => [...store.entries()].filter(([k]) => k.startsWith(`${c}/`)).map(([k, d]) => ({ id: k.slice(c.length + 1), payload: d.payload, updateTime: d.updateTime })),
    store: {
      versions: async (env, id, c) => history.filter(h => h.id === id && (!c || h.coll === c)),
      version: async (env, c, id, updated) => history.find(h => h.coll === c && h.id === id && h.updated === updated)?.payload ?? null
    },
    sha256Hex: async text => createHash('sha256').update(text).digest('hex'),
    generateCode: len => {
      codeN++;
      const a = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
      return Array.from({ length: len }, (_, i) => a[(codeN * 5 + i * 11) % 32]).join('');
    },
    now: () => (clock += 1000)
  };
  const env = { STORE: {}, ECO_TOKEN_SECRET: 'test-secret', PASS_MAIL: 'on' };
  const eco = body => handleEcoRequest({ method: 'POST', url: 'https://w/eco', body }, env, {}, '1.1.1.1', deps);
  const mcp = (path, init = {}) => handleMcp(new Request(`${ISSUER}${path}`, init), env, {}, '1.1.1.1', deps);
  return { store, history, deps, env, eco, mcp };
}

const verifier = 'v'.repeat(50);
const challenge = createHash('sha256').update(verifier).digest('base64url');

// The whole walk a connector takes: register, authorize, the Pass's page approves, the code traded.
async function connect(t, { app = 'weather' } = {}) {
  const pass = (await newPass(t.eco, t.deps, app)).data;
  const reg = await t.mcp('/mcp/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [CALLBACK], client_name: 'Claude' }) });
  const { client_id } = await reg.json();
  const auth = await t.mcp(`/mcp/authorize?${new URLSearchParams({ response_type: 'code', client_id, redirect_uri: CALLBACK, state: 's1', code_challenge: challenge, code_challenge_method: 'S256' })}`);
  const req = new URL(auth.headers.get('Location')).searchParams.get('req');
  const ok = await t.mcp('/mcp/approve', { method: 'POST', headers: { Origin: PAGE_ORIGIN }, body: JSON.stringify({ req, qt: pass.token, passcode: pass.passcode }) });
  const back = new URL((await ok.json()).redirect);
  const tok = await t.mcp('/mcp/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: back.searchParams.get('code'), code_verifier: verifier, client_id, redirect_uri: CALLBACK }) });
  const tokens = await tok.json();
  const docId = await passKey(t.env, pass.passcode);
  const call = async (name, args = {}) => {
    const res = await t.mcp('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${tokens.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    const body = await res.json();
    return { status: res.status, error: body.result?.isError, out: body.result ? (body.result.isError ? body.result.content[0].text : JSON.parse(body.result.content[0].text)) : body };
  };
  return { pass, client_id, req, back, tokens, docId, call };
}

test('the metadata points an app to the sign-in, and the door asks for it', async () => {
  const t = setup();
  const res = await (await t.mcp('/.well-known/oauth-protected-resource')).json();
  assert.equal(res.resource, RESOURCE);
  const meta = await (await t.mcp('/.well-known/oauth-authorization-server')).json();
  assert.deepEqual(meta.code_challenge_methods_supported, ['S256']);
  const bare = await t.mcp('/mcp', { method: 'POST', body: '{}' });
  assert.equal(bare.status, 401);
  assert.match(bare.headers.get('WWW-Authenticate'), /resource_metadata=/);
});

test('any app can register (Jay: "開放接給所有外部來源"), but only to return addresses OAuth allows apps', async () => {
  const t = setup();
  for (const ok of [CALLBACK, 'https://chat.example.com/oauth/callback', 'http://localhost:33418/callback', 'http://127.0.0.1:6274/cb', 'http://[::1]:8080/cb', 'cursor://anysphere.cursor-retrieval/oauth/callback', 'com.example.app:/oauth2redirect']) assert.ok(redirectAllowed(ok), ok);
  for (const bad of ['http://example.com/cb', 'javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'https://user:pw@example.com/cb', 'https://example.com/cb#x', 'https://localhost/cb', 'myapp:/cb', 'https://example.com/a b', 42]) assert.ok(!redirectAllowed(bad), String(bad));
  assert.equal(redirectShown('https://chat.example.com/oauth/callback'), 'chat.example.com');
  assert.equal(redirectShown('com.example.app:/cb'), 'com.example.app');
  const bad = await t.mcp('/mcp/register', { method: 'POST', body: JSON.stringify({ redirect_uris: ['javascript:alert(1)'] }) });
  assert.equal(bad.status, 400);
  // Another app registers; the ask names it as it said, where it returns, and vouches for no name.
  const app = await (await t.mcp('/mcp/register', { method: 'POST', body: JSON.stringify({ redirect_uris: ['https://chat.example.com/cb'], client_name: 'Other AI' }) })).json();
  const asked = await t.mcp(`/mcp/authorize?${new URLSearchParams({ response_type: 'code', client_id: app.client_id, redirect_uri: 'https://chat.example.com/cb', code_challenge: challenge, code_challenge_method: 'S256', state: 's' })}`);
  const req = new URL(asked.headers.get('Location')).searchParams.get('req');
  const body = JSON.parse(Buffer.from(req.split('.')[0], 'base64url').toString());
  assert.equal(body.n, 'Other AI');
  assert.equal(body.h, 'chat.example.com');
  assert.equal(body.v, '');
  // A client id with a redirect it didn't register: answered here, never sent there.
  const { client_id } = await (await t.mcp('/mcp/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [CALLBACK] }) })).json();
  const other = await t.mcp(`/mcp/authorize?${new URLSearchParams({ response_type: 'code', client_id, redirect_uri: 'https://claude.com/api/mcp/auth_callback', code_challenge: challenge, code_challenge_method: 'S256' })}`);
  assert.equal(other.status, 400);
  assert.equal(other.headers.get('Location'), null);
  // No PKCE: back to the client with an error, no ask made.
  const plain = await t.mcp(`/mcp/authorize?${new URLSearchParams({ response_type: 'code', client_id, redirect_uri: CALLBACK })}`);
  assert.equal(new URL(plain.headers.get('Location')).searchParams.get('error'), 'invalid_request');
});

test('the Pass’s page approves for the signed-in owner only, and a code is good once, with its verifier', async () => {
  const t = setup();
  const c = await connect(t);
  assert.equal(c.back.origin + c.back.pathname, CALLBACK);
  assert.equal(c.back.searchParams.get('state'), 's1');
  assert.equal(c.tokens.token_type, 'Bearer');
  assert.ok(c.tokens.refresh_token);
  // Another site's page can't approve.
  const foreign = await t.mcp('/mcp/approve', { method: 'POST', headers: { Origin: 'https://evil.example' }, body: JSON.stringify({ req: c.req, qt: c.pass.token, passcode: c.pass.passcode }) });
  assert.equal(foreign.status, 403);
  // Without a session of the account: refused.
  const nobody = await t.mcp('/mcp/approve', { method: 'POST', headers: { Origin: PAGE_ORIGIN }, body: JSON.stringify({ req: c.req, qt: 'x.y', passcode: c.pass.passcode }) });
  assert.equal(nobody.status, 401);
  // The code, again: gone.
  const again = await t.mcp('/mcp/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: c.back.searchParams.get('code'), code_verifier: verifier }) });
  assert.equal((await again.json()).error, 'invalid_grant');
  // A fresh code with the wrong verifier: refused.
  const ok = await t.mcp('/mcp/approve', { method: 'POST', headers: { Origin: PAGE_ORIGIN }, body: JSON.stringify({ req: c.req, qt: c.pass.token, passcode: c.pass.passcode }) });
  const code = new URL((await ok.json()).redirect).searchParams.get('code');
  const bad = await t.mcp('/mcp/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: 'x'.repeat(50) }) });
  assert.equal((await bad.json()).error, 'invalid_grant');
  // 不要: back to the app with access_denied.
  const no = await t.mcp('/mcp/approve', { method: 'POST', headers: { Origin: PAGE_ORIGIN }, body: JSON.stringify({ req: c.req, deny: true }) });
  assert.equal(new URL((await no.json()).redirect).searchParams.get('error'), 'access_denied');
});

test('A connected app reads an app’s locked data opened, changes it sealed in the app’s own form, and can undo it', async () => {
  const t = setup();
  const c = await connect(t);
  // Weather's places, kept the way the app keeps them: JSON after a mark, locked by the account's vault.
  const v = await vaultOfAccount(t.env, t.deps, c.docId);
  const coll = ECO_APPS.weather.collection;
  await t.deps.fsWrite(t.env, coll, c.docId, await sealText(v.key, v.id, 'w1:{"places":[{"name":"板橋"}],"unit":"c"}'));
  const over = await c.call('orbit_overview');
  assert.equal(over.out.apps.find(a => a.app === 'weather').hasData, true);
  const read = await c.call('orbit_read', { app: 'weather' });
  assert.deepEqual(read.out.data, { places: [{ name: '板橋' }], unit: 'c' });
  const part = await c.call('orbit_read', { app: 'weather', path: '/places/0/name' });
  assert.equal(part.out.data, '板橋');
  const changed = await c.call('orbit_change', { app: 'weather', savedVersion: read.out.savedVersion, patch: { places: [{ name: '板橋' }, { name: '花蓮' }], unit: null } });
  assert.ok(!changed.error, changed.out);
  const stored = t.store.get(`${coll}/${c.docId}`).payload;
  assert.match(stored, /^e1:/);
  const wallet = parseWallet(t.store.get(`${WALLET_COLLECTION}/${c.docId}`).payload);
  assert.equal(await openText(t.env, wallet.vault, stored), 'w1:{"places":[{"name":"板橋"},{"name":"花蓮"}]}');
  // Over a version it didn't read: nothing changes.
  const stale = await c.call('orbit_change', { app: 'weather', savedVersion: read.out.savedVersion, patch: { unit: 'f' } });
  assert.equal(stale.error, true);
  // Undone: the version it replaced put back.
  const hist = await c.call('orbit_history', { app: 'weather' });
  assert.equal(hist.out.versions[0].why, 'connector');
  await c.call('orbit_restore', { app: 'weather', version: hist.out.versions[0].version });
  assert.deepEqual((await c.call('orbit_read', { app: 'weather' })).out.data, { places: [{ name: '板橋' }], unit: 'c' });
});

test('Securities changes only through its own tools (never a patch), and signing out everywhere cuts the app off', async () => {
  const t = setup();
  const c = await connect(t);
  const stock = await c.call('orbit_change', { app: 'stock', savedVersion: '', patch: { cash: 1e9 } });
  assert.equal(stock.error, true);
  assert.equal(t.store.get(`${ECO_APPS.stock.collection}/${c.docId}`), undefined);
  await t.eco({ op: 'signout-all', qt: c.pass.token });
  assert.equal((await c.call('orbit_overview')).status, 401);
  const refresh = await t.mcp('/mcp/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: c.tokens.refresh_token }) });
  assert.equal((await refresh.json()).error, 'invalid_grant');
});

test("the handshake is answered on the signed token alone; a tool's call reads the account, and finds it signed out", async () => {
  const t = setup();
  const c = await connect(t);
  let reads = 0;
  const fsGet = t.deps.fsGet;
  t.deps.fsGet = (env, coll, id) => (coll === WALLET_COLLECTION && reads++, fsGet(env, coll, id));
  const rpc = (method, id = 1) => t.mcp('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${c.tokens.access_token}`, 'Content-Type': 'application/json', 'Mcp-Method': method }, body: JSON.stringify({ jsonrpc: '2.0', ...(id === null ? {} : { id }), method, params: {} }) });
  assert.equal((await (await rpc('initialize')).json()).result.serverInfo.name, 'orbit-pass');
  assert.equal((await rpc('notifications/initialized', null)).status, 202);
  assert.ok((await (await rpc('tools/list')).json()).result.tools.length > 10);
  assert.deepEqual((await (await rpc('ping')).json()).result, {});
  assert.equal((await (await rpc('server/discover')).json()).error.code, -32602);
  assert.equal(reads, 0);
  // (A token signed by nobody gets nothing, the handshake either.)
  const forged = await t.mcp('/mcp', { method: 'POST', headers: { Authorization: 'Bearer nope', 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  assert.equal(forged.status, 401);
  // Signed out everywhere: the handshake still answers (nothing of the account's in it), a tool doesn't.
  await t.eco({ op: 'signout-all', qt: c.pass.token });
  reads = 0;
  assert.equal((await rpc('tools/list')).status, 200);
  assert.equal(reads, 0);
  assert.equal((await c.call('orbit_overview')).status, 401);
  assert.equal(reads, 1);
});

test("the door's signed steps stay at the edge; what reads the store goes on to the Runner", async () => {
  const { runsInRunner } = await import('../runner.js');
  const post = (url, method) => new Request(url, { method: 'POST', headers: method ? { 'Mcp-Method': method } : {} });
  const at = (req) => runsInRunner(req, new URL(req.url).pathname);
  assert.equal(at(post('https://mcp.jaypengx.com/', 'initialize')), false);
  assert.equal(at(post('https://mcp.jaypengx.com/', 'tools/list')), false);
  assert.equal(at(post('https://mcp.jaypengx.com/', 'notifications/initialized')), false);
  assert.equal(at(post('https://mcp.jaypengx.com/', 'tools/call')), true);
  assert.equal(at(post('https://mcp.jaypengx.com/')), true);
  assert.equal(at(post('https://api.jaypengx.com/mcp', 'tools/list')), false);
  assert.equal(at(post('https://api.jaypengx.com/api/mcp', 'tools/call')), true);
  assert.equal(at(new Request('https://mcp.jaypengx.com/.well-known/oauth-protected-resource')), false);
  assert.equal(at(new Request('https://mcp.jaypengx.com/mcp/authorize?client_id=x')), false);
  assert.equal(at(post('https://mcp.jaypengx.com/mcp/register')), false);
  assert.equal(at(post('https://mcp.jaypengx.com/mcp/token')), true);
  assert.equal(at(post('https://mcp.jaypengx.com/mcp/approve')), true);
  // (The rest as before: a Pass call goes on, a data file's read stays.)
  assert.equal(at(new Request('https://api.jaypengx.com/eco', { method: 'POST' })), true);
  assert.equal(at(new Request('https://api.jaypengx.com/data/news/index.json')), false);
});

test('a refresh token gives a new pair while the account is still signed in; MCP=off closes the door', async () => {
  const t = setup();
  const c = await connect(t);
  const r = await t.mcp('/mcp/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: c.tokens.refresh_token, client_id: c.client_id }) });
  assert.ok((await r.json()).access_token);
  t.env.MCP = 'off';
  assert.equal((await t.mcp('/.well-known/oauth-protected-resource')).status, 503);
});

test('each app’s packed form comes back as the app wrote it', async () => {
  const value = { teachers: [['M', '數學']], week: [[], ['M']] };
  for (const sample of [`[ORBIT]x[/ORBIT]`, `m1:H4sIAAAA`, 'w1:{}', '{}', '[1]']) {
    const f = formatOf(sample);
    assert.ok(f, sample);
    const packed = await pack(f, value);
    assert.deepEqual(formatOf(packed), f);
    assert.deepEqual(await unpack(packed), value);
  }
  assert.equal(formatOf('plain words'), null);
  assert.deepEqual(mergePatch({ a: 1, b: { c: 2, d: 3 } }, { b: { d: null, e: 4 }, f: [1] }), { a: 1, b: { c: 2, e: 4 }, f: [1] });
  assert.equal(pointer({ a: [{ 'x/y': 5 }] }, '/a/0/x~1y'), 5);
});

test('the development server (Jay: "如果開發版需要一個worker就給他", "任何人使用開發版都要能使用"): its own address and page, open to every account', async () => {
  const t = setup();
  Object.assign(t.env, { MCP_ORIGIN: 'https://orbit-mcp-dev.example.workers.dev', MCP_APPROVE: 'https://orbit.example.com/__dev/b/development/app/mcp/', MCP_ONE: '1' });
  const meta = await (await t.mcp('/.well-known/oauth-protected-resource')).json();
  assert.equal(meta.resource, 'https://orbit-mcp-dev.example.workers.dev/mcp');
  const server = await (await t.mcp('/.well-known/oauth-authorization-server')).json();
  assert.equal(server.token_endpoint, 'https://orbit-mcp-dev.example.workers.dev/mcp/token');
  assert.match((await t.mcp('/mcp', { method: 'POST', body: '{}' })).headers.get('WWW-Authenticate'), /orbit-mcp-dev\.example\.workers\.dev/);
  // A one-account claim left from its first try (and its old var) blocks no one.
  await t.deps.fsWrite(t.env, 'eco-pairs', 'mcp-dev-owner', JSON.stringify({ d: 'someone-else', exp: t.deps.now() + 1e9 }));
  const first = await connect(t);
  assert.ok(first.tokens.access_token);
  assert.equal((await first.call('orbit_overview')).status, 200);
  const pass = (await newPass(t.eco, t.deps, 'weather')).data;
  const { client_id } = await (await t.mcp('/mcp/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [CALLBACK] }) })).json();
  const auth = await t.mcp(`/mcp/authorize?${new URLSearchParams({ response_type: 'code', client_id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: 'S256' })}`);
  assert.ok(auth.headers.get('Location').startsWith('https://orbit.example.com/__dev/b/development/app/mcp/?req='));
  const req = new URL(auth.headers.get('Location')).searchParams.get('req');
  const yes = await t.mcp('/mcp/approve', { method: 'POST', headers: { Origin: PAGE_ORIGIN }, body: JSON.stringify({ req, qt: pass.token, passcode: pass.passcode }) });
  assert.equal(yes.status, 200);
});

test('the development server is only the door', async () => {
  const { default: dev } = await import('../dev-mcp-worker.js');
  const res = await dev.fetch(new Request('https://orbit-mcp-dev.example.workers.dev/eco', { method: 'POST' }), {});
  assert.equal(res.status, 404);
  const meta = await (await dev.fetch(new Request('https://x/.well-known/oauth-protected-resource'), { MCP_ORIGIN: 'https://d.example' })).json();
  assert.equal(meta.resource, 'https://d.example/mcp');
});

test('mcp.<domain> is the door itself, the same address before and after it goes live', async () => {
  const { default: dev } = await import('../dev-mcp-worker.js');
  const { MCP_HOST } = await import('../mcp.js');
  const env = { MCP_ORIGIN: 'https://d.example', ECO_TOKEN_SECRET: 'x'.repeat(48) };
  const meta = await (await dev.fetch(new Request(`https://${MCP_HOST}/.well-known/oauth-protected-resource`), env)).json();
  assert.equal(meta.resource, `https://${MCP_HOST}`);
  const server = await (await dev.fetch(new Request(`https://${MCP_HOST}/.well-known/oauth-authorization-server`), env)).json();
  assert.equal(server.token_endpoint, `https://${MCP_HOST}/mcp/token`);
  const res = await dev.fetch(new Request(`https://${MCP_HOST}/`, { method: 'POST', body: '{}' }), env);
  assert.equal(res.status, 401);
  assert.match(res.headers.get('WWW-Authenticate'), new RegExp(`https://${MCP_HOST.replace(/\./g, '\\.')}/\\.well-known`));
  assert.equal((await dev.fetch(new Request(`https://${MCP_HOST}/eco`, { method: 'POST' }), env)).status, 404);
});

test('the AI apps see every app’s own tools beside the general ones', async () => {
  const t = setup();
  const c = await connect(t);
  const res = await t.mcp('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${c.tokens.access_token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  const names = (await res.json()).result.tools.map(x => x.name);
  for (const n of ['orbit_read', 'money_add', 'class_todo_add', 'transit_trip_add', 'weather_pin_add', 'news_follow', 'words_bookmark', 'sports_leagues', 'beats_list_save', 'law_follow', 'securities_order']) assert.ok(names.includes(n), n);
  // Nothing saved yet: a tool says so, and nothing is written.
  const none = await c.call('money_add', { kind: 'out', amount: 50, account: '現金' });
  assert.equal(none.error, true);
  assert.match(none.out, /open it once/);
});

test('limits as the Pass counts them: a network an hour before sign-in, an account a minute after, no lock', async () => {
  const t = setup();
  const seen = [];
  t.deps.rateLimitResponse = async (env, ip, feature, limit) => (seen.push([feature, limit]), feature === 'mcp:register' && seen.filter(s => s[0] === feature).length > limit ? { status: 429 } : null);
  const c = await connect(t);
  assert.deepEqual(seen.find(s => s[0] === 'mcp:register'), ['mcp:register', 20]);
  assert.ok(seen.some(s => s[0] === 'mcp:token') && seen.some(s => s[0] === 'mcp:authorize'));
  for (let i = 0; i < 19; i++) await t.mcp('/mcp/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [CALLBACK] }) });
  assert.equal((await t.mcp('/mcp/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [CALLBACK] }) })).status, 429);
  // A batch over 20 calls: refused whole.
  const many = Array.from({ length: 21 }, (_, i) => ({ jsonrpc: '2.0', id: i, method: 'ping' }));
  const big = await t.mcp('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${c.tokens.access_token}` }, body: JSON.stringify(many) });
  assert.equal(big.status, 400);
  // Each call in a batch counts toward the 60 a minute (one minute held still).
  const still = Math.floor(t.deps.now() / 60_000 + 30) * 60_000;
  t.deps.now = () => still;
  const twenty = Array.from({ length: 20 }, (_, i) => ({ jsonrpc: '2.0', id: i, method: 'ping' }));
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await t.mcp('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${c.tokens.access_token}` }, body: JSON.stringify(twenty) })).status);
  assert.deepEqual(codes, [200, 200, 200, 429]);
});

test('the MCP’s version without a handshake: each ask says its version, and is told what it needs', async () => {
  const t = setup();
  const c = await connect(t);
  const V = 'io.modelcontextprotocol/protocolVersion';
  const ask = async (method, { params = {}, version = '2026-07-28', headers = {}, id = 1 } = {}) => {
    const res = await t.mcp('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${c.tokens.access_token}`, 'Content-Type': 'application/json', 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': method, ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params: { ...params, ...(version ? { _meta: { [V]: version } } : {}) } }) });
    return { status: res.status, body: await res.json() };
  };
  const found = (await ask('server/discover')).body.result;
  assert.equal(found.resultType, 'complete');
  assert.ok(found.supportedVersions.includes('2026-07-28') && found.supportedVersions.includes('2025-06-18'));
  assert.ok(found.ttlMs > 0 && found.cacheScope === 'public' && found.instructions.includes('Orbit'));
  assert.equal(found._meta['io.modelcontextprotocol/serverInfo'].name, 'orbit-pass');
  const list = (await ask('tools/list')).body.result;
  assert.ok(list.tools.length > 50 && list.ttlMs > 0 && list.resultType === 'complete');
  const call = await ask('tools/call', { params: { name: 'orbit_guide', arguments: {} }, headers: { 'Mcp-Name': 'orbit_guide' } });
  assert.equal(call.body.result.resultType, 'complete');
  assert.ok(JSON.parse(call.body.result.content[0].text).apps.length);
  // What doesn't fit is refused, saying why.
  const bad = async (...a) => { const r = await ask(...a); return [r.status, r.body.error?.code]; };
  assert.deepEqual(await bad('tools/list', { version: '' }), [400, -32602]);
  assert.deepEqual(await bad('tools/list', { version: '2030-01-01', headers: { 'MCP-Protocol-Version': '2030-01-01' } }), [400, -32022]);
  assert.deepEqual(await bad('tools/list', { headers: { 'Mcp-Method': 'tools/call' } }), [400, -32020]);
  assert.deepEqual(await bad('tools/call', { params: { name: 'orbit_guide' }, headers: { 'Mcp-Name': 'orbit_read' } }), [400, -32020]);
  for (const gone of ['ping', 'initialize', 'nope/nope']) assert.deepEqual(await bad(gone), [404, -32601]);
});
