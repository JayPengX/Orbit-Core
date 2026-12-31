// Orbit Beats for the AI apps (mcp/beats.js): songs written by the app's own code (its ask.mjs,
// here a stand-in with the same answers), kept in the person's library and playlists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAppTools } from '../mcp-apps.js';
import { pack, formatOf } from '../mcp.js';
import { unpack } from '../privacy-mail.js';

const NOW = Date.parse('2026-12-18T02:00:00Z');
const FORMAT = { kind: 'gzip', mark: 'b1:' };
async function rig(value) {
  let doc = value ? await pack(FORMAT, value) : null;
  const asked = [];
  let n = 0;
  const { tools } = makeAppTools({
    appName: id => id,
    pack,
    formatOf: t => formatOf(t) || FORMAT,
    readApp: async () => ({ doc: { exists: doc != null, updateTime: 'u' }, text: doc ?? '', value: doc ? await unpack(doc) : null }),
    writeApp: async (ctx, app, d, t) => ((doc = t), 'u2')
  });
  const ask = async (env, slug, app, question, args) => {
    asked.push({ slug, question, args });
    if (question === 'music') return { styles: [{ id: 'lofi', name: 'Lo-fi', bpm: '70–90' }], moods: ['專注'], picks: [{ title: '晨光' }], goodNow: '專注' };
    if (args.style === 'polka') throw new Error('沒有這個曲風。(No such style.)');
    return { id: `gen:${++n}`, entry: { n: `雨後 ${n}`, r: { seed: n }, i: { style: 'lofi', bpm: args.bpm || 80, seconds: 180 } }, song: { title: `雨後 ${n}`, style: 'Lo-fi', bpm: args.bpm || 80 } };
  };
  const ctx = { env: {}, docId: 'demo', deps: { now: () => NOW, ask, sha256Hex: async () => 'a'.repeat(64) } };
  const call = (name, args = {}) => tools.find(t => t.name === name).run(args, ctx).catch(e => ({ error: e.message }));
  return { call, asked, saved: () => unpack(doc) };
}
const LIB = { v: 1, songs: { old: { n: '舊歌', t: 5, u: 5, r: {}, i: {} } }, lists: { l1: { n: '讀書', s: ['old'], t: 5, u: 5 } } };

test('songs made: the app’s own, kept in the library and a playlist by its name; no account goes with the ask', async () => {
  const r = await rig(LIB);
  const out = await r.call('beats_make', { style: 'lofi', bpm: 84, count: 3, playlist: '讀書' });
  assert.equal(out.made.length, 3, out.error);
  assert.equal(out.playlist.songs, 4);
  const v = await r.saved();
  assert.equal(v.lists.l1.s[0], 'old');
  assert.equal(v.songs['gen:1'].i.bpm, 84);
  assert.ok(v.songs['gen:1'].u === NOW);
  assert.ok(r.asked.every(a => a.slug === 'beats' && !JSON.stringify(a).includes('demo')));
});
test('one song named; a new playlist made for a new name; what can’t be made is said', async () => {
  const r = await rig(LIB);
  const out = await r.call('beats_make', { mood: '專注', name: '段考週', playlist: '晚上' });
  assert.equal(out.made[0].title, '段考週');
  const v = await r.saved();
  assert.equal(Object.values(v.lists).filter(l => l.n === '晚上').length, 1);
  assert.match((await r.call('beats_make', { style: 'polka' })).error, /曲風/);
  assert.match((await r.call('beats_make', { count: 2, name: 'x' })).error, /single/);
});
test('the library with what Beats can play, only when asked for', async () => {
  const r = await rig(LIB);
  assert.equal((await r.call('beats_library')).styles, undefined);
  assert.equal(r.asked.length, 0);
  const out = await r.call('beats_library', { more: ['styles', 'picks'] });
  assert.equal(out.styles[0].id, 'lofi');
  assert.equal(out.lists[0].songs[0].name, '舊歌');
});
