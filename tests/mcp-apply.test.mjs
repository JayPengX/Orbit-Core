// 大學選系 for the AI apps (mcp/apply.js): its own code is asked (here a stand-in; Apply tests its ask.mjs), sent only
// the 級分 and what's asked about; what the person saved is changed as the app itself would save it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAppTools } from '../mcp-apps.js';
import { packApply, unpackApply } from '../mcp/apply.js';

const DEPTS = { '001012': ['國立臺灣大學', '中國文學系', '001', 6], '004012': ['國立成功大學', '法律學系', '004', 2], '004022': ['國立成功大學', '政治學系', '004', 2], '004032': ['國立成功大學', '經濟學系', '004', 2], '101062': ['國立政治大學', '法律學系', '101', null], '101072': ['國立政治大學', '會計學系', '101', null], '101082': ['國立政治大學', '財政學系', '101', null], '101092': ['國立政治大學', '金融學系', '101', null] };
async function rig(st) {
  let code = st ? await packApply(st) : null;
  const asked = [];
  const answers = {
    list: ({ codes }) => ({ depts: codes.map(c => (DEPTS[c] ? { code: c, name: DEPTS[c].slice(0, 2).join(' '), reach: '差一點', schoolId: DEPTS[c][2], limit: DEPTS[c][3] } : { code: c, unknown: true })), clashes: [] }),
    find: ({ q }) => ({ found: 1, depts: [{ code: '101062', name: `國立政治大學 法律學系 ${q || ''}`, city: '臺北市' }] }),
    mock: ({ name, date, scores, standards }) => ({ n: name, d: date || '2026-10-28', s: scores, std: standards || { 國: { 頂標: 13 } }, standardsFrom: '翰林' }),
    mark: ({ answer }) => ({ key: 'gsat-115-ma#1', subject: '數學A', right: answer === '2', got: answer === '2' ? 5 : 0, points: 5, answer: '2' }),
    questions: ({ keys }) => ({ questions: (keys || ['gsat-115-ma#1']).map(k => ({ paper: k.split('#')[0], number: k.split('#')[1], pictures: ['exams/img/aa11.webp', 'https://elsewhere/x.png'] })) })
  };
  const { tools, finders } = makeAppTools({
    appName: () => '大學選系', pack: null, formatOf: null,
    readApp: async () => (code == null ? { doc: { exists: false }, text: '', value: null } : { doc: { exists: true, updateTime: 'u' }, text: code, value: code }),
    writeApp: async (ctx, app, doc, text) => ((code = text), 'u2')
  });
  const ctx = { env: {}, docId: 'doc-示範', deps: { now: () => Date.parse('2026-12-31T04:00:00Z'), sha256Hex: async () => 'ab'.repeat(32), siteFile64: async (env, p) => `64:${p}`, ask: async (env, slug, app, q, args) => (asked.push([slug, q, args]), answers[q](args)) } };
  const run = async (name, args = {}) => tools.find(t => t.name === name).run(args, ctx);
  return { run, asked, finders, ctx, saved: async () => unpackApply(code) };
}
const STATE = { v: 1, at: 5, scores: { 國: '10', 英: '15', 數A: '' }, stdYear: '115', src: 'test', mocks: [{ id: 'm1', n: '校內模考', d: '2026-11-11', s: { 國: '9' }, std: null }], plan: ['001012'], fav: ['001012', '101062'], ex: { acc: { 數學A: [1, 2] }, wrong: ['gsat-115-ma#1'], hist: { 'gsat-115-ma': [{ d: '2026-12-01', g: 60, m: 100, t: 5400 }] } }, hol: ['I'] };

test('what is saved, named, with each one’s chance; the ask carries scores, never whose', async () => {
  const r = await rig(STATE);
  const out = await r.run('apply_saved');
  assert.deepEqual(out.scores, { 國: '10', 英: '15' });
  assert.deepEqual([out.plan[0].name, out.plan[0].reach, out.candidates.map(c => c.code)], ['國立臺灣大學 中國文學系', '差一點', ['101062']]);
  assert.deepEqual([out.practice.papers[0].minutes, out.practice.wrongByPaper['gsat-115-ma']], [90, 1]);
  assert.ok(!('schoolId' in out.plan[0]));
  const said = JSON.stringify(r.asked);
  for (const own of ['doc-示範', '校內模考', 'hist', '"hol"']) assert.ok(!said.includes(own), own);
  assert.match((await (await rig(null)).run('apply_saved')).note, /Nothing saved/);
});

test('other scores asked about stand in for the saved ones', async () => {
  const r = await rig(STATE);
  assert.equal((await r.run('apply_find', { query: '政大' })).judgedOn, '學測級分');
  assert.equal((await r.run('apply_find', { query: '政大', scores: { 國: 12 } })).judgedOn, 'the scores given');
  assert.deepEqual(r.asked[1][2].you.scores, { 國: 12 });
  assert.equal((await r.finders.get('apply')('政大', r.ctx))[0].open.args.codes[0], '101062');
});

test('scores and 模考: only what was given changes, the newest copy wins', async () => {
  const r = await rig(STATE);
  const out = await r.run('apply_scores_set', { scores: { 數A: 9, 英: null }, mock: { name: '第三次學測模擬考', scores: { 國: 12 } } });
  const st = await r.saved();
  assert.deepEqual([st.scores.國, st.scores.英, st.scores.數A], ['10', '', '9']);
  assert.equal(st.mocks.length, 2);
  assert.equal(st.src, st.mocks[1].id);
  assert.equal(out.judgedOn, '模考：第三次學測模擬考');
  assert.ok(st.at > STATE.at && st.hol[0] === 'I');
  await r.run('apply_scores_set', { mock: { id: st.mocks[1].id, remove: true } });
  assert.deepEqual([(await r.saved()).mocks.length, (await r.saved()).src], [1, 'test']);
  await r.run('apply_scores_set', { use: '校內模考', ast: { 歷: 45, 地: null } });
  assert.deepEqual([(await r.saved()).src, (await r.saved()).astSrc, (await r.saved()).ast.歷], ['m1', 'own', '45']);
  await assert.rejects(r.run('apply_scores_set', {}), /Nothing to change/);
  await assert.rejects(r.run('apply_scores_set', { mock: { id: 'zz', remove: true } }), /No 模考/);
});

test('志願 and 候選 keep the app’s rules: six, a school’s own limit, a 志願 out stays a 候選', async () => {
  const r = await rig(STATE);
  await r.run('apply_list_set', { list: '志願', add: ['101062', '004012'], order: ['101062', '004012', '001012'] });
  assert.deepEqual((await r.saved()).plan, ['101062', '004012', '001012']);
  await r.run('apply_list_set', { list: '志願', remove: ['001012'] });
  assert.ok((await r.saved()).fav.includes('001012'));
  await assert.rejects(r.run('apply_list_set', { list: '志願', add: ['004022', '004032'] }), /at most 2/);
  await assert.rejects(r.run('apply_list_set', { list: '志願', add: ['101072', '101082', '101092', '004022', '001012'] }), /6 志願/);
  await assert.rejects(r.run('apply_list_set', { list: '候選', remove: ['101062'] }), /is a 志願/);
  await assert.rejects(r.run('apply_list_set', { list: '候選', add: ['999999'] }), /No 個人申請/);
  await assert.rejects(r.run('apply_list_set', { list: '志願', order: ['101062'] }), /order must be/);
  assert.deepEqual((await r.saved()).plan, ['101062', '004012']);
});

test('考古題: the 錯題本, its pictures, and an answer recorded as 練習 does', async () => {
  const r = await rig(STATE);
  const q = await r.run('apply_questions', { from: '錯題本' });
  assert.deepEqual(r.asked[0][2].keys, ['gsat-115-ma#1']);
  assert.deepEqual(q.images.map(i => i.data), ['64:apply/exams/img/aa11.webp']);
  const right = await r.run('apply_answer', { paper: 'gsat-115-ma', number: 1, answer: '2' });
  assert.equal(right.right, true);
  assert.deepEqual([(await r.saved()).ex.acc.數學A, (await r.saved()).ex.wrong], [[2, 3], []]);
  await r.run('apply_answer', { paper: 'gsat-115-ma', number: 1, answer: '3' });
  assert.deepEqual([(await r.saved()).ex.acc.數學A, (await r.saved()).ex.wrong], [[2, 4], ['gsat-115-ma#1']]);
});
