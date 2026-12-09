import test from 'node:test';
import assert from 'node:assert/strict';
import { siteFor, folderRules, ownHeaders } from '../deploy/cf-site.mjs';

test('each repo gets its own Worker on its own paths', () => {
  const law = siteFor('Orbit-Law', 'example.tw');
  assert.equal(law.name, 'orbit-law');
  assert.deepEqual(law.put, [['', '/law']]);
  assert.deepEqual(law.routes, ['orbit.example.tw/law*']);
  const core = siteFor('Orbit-Core', 'example.tw');
  assert.ok(core.routes.includes('orbit.example.tw/*'));
  assert.ok(core.routes.includes('example.tw/Orbit-Core*'));
  assert.deepEqual(siteFor('Orbit-Showcase', 'example.tw').routes, ['example.tw/*']);
  assert.throws(() => siteFor('Orbit-Nothing', 'example.tw'));
  assert.throws(() => siteFor('Orbit-Law', ''));
});

test('folders answer as on GitHub Pages', () => {
  assert.deepEqual(folderRules(['/index.html', '/law/index.html', '/law/app.js']), ['/ /index.html 200', '/law/ /law/index.html 200', '/law /law/ 301']);
});

test("a repo's own _headers move under where it's put", () => {
  const text = '# keep\n/samples/*\n  Cache-Control: public, max-age=31536000, immutable\n\n/empty\n';
  assert.equal(ownHeaders(text, [['', '/beats']]), '/beats/samples/*\n  Cache-Control: public, max-age=31536000, immutable\n');
  assert.equal(ownHeaders(text, [['home', '/'], ['', '/showcase']]).split('\n')[0], '/showcase/samples/*');
  assert.equal(ownHeaders('', [['', '/beats']]), '');
});

test('every page at one address: nothing forwarded, no second copy under the kit (Jay 11-14: no legacy forwards)', () => {
  const core = siteFor('Orbit-Core', 'example.tw');
  // (The owner's panel on its own host only, admin.<domain>: never under the apps' address, Jay 12-01.)
  assert.ok(!core.put.some(([from]) => from === 'admin'));
  const admin = siteFor('Orbit-Core-admin', 'example.tw');
  assert.deepEqual(admin.routes, ['admin.example.tw/*']);
  assert.ok(admin.put.some(([from, to]) => from === 'admin' && to === '/'));
  assert.ok(admin.skip.includes('admin') && admin.skip.includes('app'));
  for (const s of ['admin', 'app', 'index.html']) assert.ok(core.skip.includes(s), s);
  // (The homepage, 大學選系 at /apply/ in it, only at jaypengx.com/: never again under /showcase/home/.)
  assert.ok(siteFor('Orbit-Showcase', 'example.tw').skip.includes('home'));
  for (const repo of ['Orbit-Core', 'Orbit-Showcase', 'Orbit-Law']) assert.equal(siteFor(repo, 'example.tw').redirects, undefined, repo);
  assert.deepEqual(core.put.filter(([from]) => from === '').map(([, to]) => to), ['/Orbit-Core']);
  // Its own _headers block moves with it, not under the shared copies.
  assert.equal(ownHeaders('/admin/*\n  X-Frame-Options: DENY\n', admin.put, admin.skip), '/*\n  X-Frame-Options: DENY\n');
});

test('/key/ (the giveaway, retired 11-14) is gone: no page and no forward (Jay 11-14: no legacy forwarding)', () => {
  const core = siteFor('Orbit-Core', 'example.tw');
  assert.ok(!core.put.some(([from]) => from === 'key'));
  assert.ok(!(core.redirects || []).some(r => String(r).startsWith('/key')));
});

test("Android's Orbits at their own paths: /app/o/<id>/ is /app/'s files, rewritten (never a copy, never a redirect)", () => {
  const core = siteFor('Orbit-Core', 'example.tw');
  assert.deepEqual(core.rewrites, ['/app/o/:id/ /app/index.html 200', '/app/o/:id/* /app/:splat 200']);
});

test('a renamed site Worker: the new one up first, each route handed over, then the old one deleted; gone already, nothing (12-09)', async () => {
  const { takeOver, RENAMED } = await import('../deploy/cf-site.mjs');
  assert.equal(RENAMED['orbit-core'], 'orbit-pass');
  assert.equal(siteFor('Orbit-Core', 'example.tw').name, 'orbit-core');
  const was = globalThis.fetch;
  const env = { ...process.env };
  process.env.CLOUDFLARE_API_TOKEN = 't';
  process.env.CLOUDFLARE_ACCOUNT_ID = 'acc';
  const run = async there => {
    const log = [];
    globalThis.fetch = async (url, init = {}) => {
      const path = url.replace('https://api.cloudflare.com/client/v4', '');
      log.push(`${init.method || 'GET'} ${path}${init.body ? ` ${init.body}` : ''}`);
      const r = path.endsWith('/settings') ? { success: there } : path.startsWith('/zones?') ? { result: [{ id: 'z' }] } : path === '/zones/z/workers/routes' ? { result: [{ id: 'r1', pattern: 'orbit.example.tw/*', script: 'orbit-pass' }, { id: 'r2', pattern: 'orbit.example.tw/law*', script: 'orbit-law' }, { id: 'r3', pattern: 'example.tw/Orbit-Core*', script: 'orbit-pass' }] } : { success: true };
      return { json: async () => r };
    };
    await takeOver('orbit-pass', 'orbit-core', 'example.tw', async () => void log.push('UP orbit-core'));
    return log;
  };
  try {
    const log = await run(true);
    const at = s => log.findIndex(l => l.startsWith(s));
    assert.ok(at('UP orbit-core') < at('PUT /zones/z/workers/routes/r1'), 'up before any route moves');
    assert.ok(log.includes('PUT /zones/z/workers/routes/r1 {"pattern":"orbit.example.tw/*","script":"orbit-core"}'));
    assert.ok(log.includes('PUT /zones/z/workers/routes/r3 {"pattern":"example.tw/Orbit-Core*","script":"orbit-core"}'));
    assert.ok(!log.some(l => l.includes('/routes/r2')), 'another Worker’s route left alone');
    assert.ok(at('DELETE /accounts/acc/workers/scripts/orbit-pass') > at('PUT /zones/z/workers/routes/r3'), 'deleted last');
    const none = await run(false);
    assert.ok(!none.includes('UP orbit-core') && !none.some(l => l.startsWith('DELETE') || l.startsWith('PUT')));
  } finally {
    globalThis.fetch = was;
    process.env = env;
  }
});
