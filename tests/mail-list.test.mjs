// The mailbox's list (Jay 12-28: Mail "laggy"): the minute's check and each search read only the
// threads' ids and stamps, and a thread whole again only when it changed since this Worker last read it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boxOps, BOX_COLL } from '../inbox.js';

// A store that answers as D1's does: ids alone (no documents) when asked for ids, a new stamp each write.
function store() {
  const docs = new Map();
  let n = 0;
  const reads = { whole: 0, one: 0 };
  const put = t => docs.set(t.id, { payload: JSON.stringify(t), updateTime: `s${++n}` });
  const deps = {
    now: () => 1_000,
    fsList: async (_env, coll, _size, { idsOnly = false } = {}) => {
      if (coll !== BOX_COLL) return [];
      if (!idsOnly) reads.whole++;
      return [...docs].map(([id, d]) => ({ id, payload: idsOnly ? '' : d.payload, updateTime: d.updateTime }));
    },
    fsGet: async (_env, coll, id) => ((coll === BOX_COLL && docs.has(id) && reads.one++), docs.has(id) ? { exists: true, ...docs.get(id) } : { exists: false }),
    fsWrite: async () => {}
  };
  return { docs, put, deps, reads };
}
const thread = (id, subject, text, last) => ({ id, ch: 'mail', box: 'hello', subject, who: { name: '示範寄件人', addr: 'a@example.com' }, at: last, last, msgs: [{ id: 'm1', by: 'them', at: last, text }] });
const env = { DATA: null };

test('mailbox list: read whole once, then only what changed', async () => {
  const s = store();
  for (let i = 0; i < 30; i++) s.put(thread(`tlist${i}`, `主旨 ${i}`, `內容 ${i}`, i));
  const first = await boxOps.box({ env, deps: s.deps, body: {} });
  assert.equal(first.threads.length, 30);
  assert.equal(first.threads[0].id, 'tlist29', 'newest first');
  assert.deepEqual(s.reads, { whole: 1, one: 0 }, 'a new Worker reads them all in one go');

  await boxOps.box({ env, deps: s.deps, body: {} });
  assert.deepEqual(s.reads, { whole: 1, one: 0 }, 'nothing changed: no thread read again');

  s.put({ ...thread('tlist3', '主旨 3', '新的回覆：示範公園', 99) });
  s.docs.delete('tlist5');
  const next = await boxOps.box({ env, deps: s.deps, body: {} });
  assert.deepEqual(s.reads, { whole: 1, one: 1 }, 'one changed: only it is read');
  assert.equal(next.threads.length, 29);
  assert.equal(next.threads[0].id, 'tlist3');
  assert.equal(next.threads[0].snippet, '新的回覆：示範公園');
  assert.ok(!next.threads.some(t => t.id === 'tlist5'), 'a deleted thread leaves the list');

  const found = await boxOps.box({ env, deps: s.deps, body: { q: '示範公園' } });
  assert.deepEqual(found.threads.map(t => t.id), ['tlist3'], 'a search still finds words inside a message');
  assert.deepEqual(s.reads, { whole: 1, one: 1 }, 'and reads nothing again');
});
