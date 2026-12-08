// 學校公告 as a notice (Jay 12-08: "new school's announcement as a kind of push
// notification … still cheap for my AI"): the Worker looks once an hour in the
// daytime at the list every student of that school shares, and tells a student
// only what the school posted since, that's theirs (跟你有關). A school's first
// read never floods, nothing is read at night, and an app sending its list again
// never makes a told one told twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newsCheck } from '../class-news.js';
import { handlePush } from '../push.js';

const SITE = 'https://www.n.hcc.edu.tw/';
const feed = items => `<rss><channel>${items.map(([t, d, n]) => `<item><title>${t}</title><link>${SITE}content?a=${n}</link><pubDate>${d} 08:00:00</pubDate></item>`).join('')}</channel></rss>`;
const school = pages => async u => (pages[u] == null ? new Response('', { status: 404 }) : new Response(pages[u], { headers: { 'Content-Type': u.includes('rss') ? 'application/xml' : 'text/html' } }));

test('a new post for the student is told once; teachers’, another grade’s, a first read and the night are not', async () => {
  const pages = { [SITE]: `<a class="rssIcon" href="/rssfeeds?a=1" title="RSS">RSS</a>`, [`${SITE}rssfeeds?a=1`]: feed([['第二次期中考考程表', '2026-12-04', 1], ['全校防災演練', '2026-12-07', 2]]) };
  const reads = [];
  const fetchFn = async (u, i) => (reads.push(u), school(pages)(u, i));
  const store = new Map();
  const env = { DATA: { get: async k => (store.has(k) ? { json: async () => JSON.parse(store.get(k)) } : null), put: async (k, v) => store.set(k, v) } };
  const at = h => Date.parse(`2026-12-08T${String(h - 8).padStart(2, '0')}:00:00Z`); // Taiwan's hour h
  const ask = (h, grade, since = 0) => newsCheck(env, { site: SITE, grade, since, name: '新竹高中' }, { cap: 0, now: at(h), fetchFn, waitMs: 2000 });

  assert.equal(await ask(9, '2'), null, 'the school’s first read: what it already had is not news');
  // Two hours on, the school posts one for 高二 and one for teachers.
  pages[`${SITE}rssfeeds?a=1`] = feed([['高二選課說明會', '2026-12-08', 3], ['教師研習公告', '2026-12-08', 4], ['第二次期中考考程表', '2026-12-04', 1], ['全校防災演練', '2026-12-07', 2]]);
  const told = await ask(11, '2');
  assert.equal(told.title, '新竹高中公告');
  assert.match(told.body, /高二選課說明會/);
  assert.doesNotMatch(told.body, /教師研習/);
  assert.equal(told.since, at(11), 'what was told: from when Orbit first saw it');
  assert.equal(await ask(11, '1'), null, '高一: not theirs');
  assert.equal(await ask(12, '2', told.since), null, 'told once');
  reads.length = 0;
  assert.equal(await ask(23, '2'), null, 'at night: nothing');
  assert.deepEqual(reads, [], 'and nothing read');
});

// A KV that lives in memory, as Workers has it.
const memoryKv = () => {
  const m = new Map();
  return { get: async (k, type) => (m.has(k) ? (type === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => void m.set(k, v), delete: async k => void m.delete(k), list: async () => ({ keys: [...m.keys()].map(name => ({ name })), list_complete: true }), m };
};

test('the app sending its list again keeps what the Worker told and the watch’s hour', async () => {
  const kv = memoryKv();
  const env = { RATE_LIMIT_KV: kv };
  const s = { d: 'acct', a: 'orbit' };
  const post = (path, body) => handlePush(new Request(`https://w${path}`, { method: 'POST', body: JSON.stringify(body) }), env, {}, s, path);
  const now = Date.now();
  const watch = (since, at) => ({ at, until: now + 20 * 86_400_000, tag: 'class-news', kind: 'news', check: { news: { site: SITE, grade: '2', since, name: '新竹高中' } } });
  await post('/push/schedule', { items: [watch(1000, now + 3_600_000)] });
  const rec = JSON.parse(kv.m.get('push:acct:orbit'));
  assert.deepEqual(rec.items[0].check, { news: { site: SITE, grade: '2', since: 1000, name: '新竹高中' } });
  // The Worker told one (since moved on) and looks again sooner than the app's next copy asks.
  rec.items[0].check.news.since = 5000;
  rec.items[0].at = now + 600_000;
  kv.m.set('push:acct:orbit', JSON.stringify(rec));
  await post('/push/schedule', { items: [watch(2000, now + 3_600_000)] });
  const after = JSON.parse(kv.m.get('push:acct:orbit')).items[0];
  assert.equal(after.check.news.since, 5000, 'an older copy on the phone never brings a told one back');
  assert.equal(after.at, now + 600_000, 'an open doesn’t put the hour off');
  // A bad site is never watched.
  await post('/push/schedule', { items: [{ ...watch(0, now + 60_000), check: { news: { site: 'https://evil.example/', grade: '2', since: 0 } } }] });
  assert.equal(JSON.parse(kv.m.get('push:acct:orbit')).items[0]?.check, undefined);
});
