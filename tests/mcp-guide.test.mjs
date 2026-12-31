// The door for an AI that has never seen Orbit (mcp/guide.js, mcp/orbit.js): what it's told is true
// of the tools there are, short enough to choose from, and one search finds things in every app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS } from '../mcp.js';
import { GUIDE, INSTRUCTIONS } from '../mcp/guide.js';
import { orbitTools, PROMPTS, promptOf } from '../mcp/orbit.js';
import { doorPage } from '../mcp/page.js';
import { existsSync, readFileSync } from 'node:fs';

const names = new Set(TOOLS.map(t => t.name));

test('the guide names only tools that exist, and every app has questions', () => {
  for (const [app, g] of Object.entries(GUIDE)) {
    assert.ok(g.ask.length >= 1 && g.what.length > 20, app);
    for (const [q, tool] of g.ask) assert.ok(names.has(tool), `${app}: ${q} → ${tool}`);
    assert.ok(TOOLS.some(t => t.name.startsWith(`${app}_`)), app);
  }
  for (const t of TOOLS) assert.ok(t.name.startsWith('orbit_') || GUIDE[t.name.split('_')[0]], t.name);
  for (const [, tool] of INSTRUCTIONS.matchAll(/\b((?:orbit|sports|money|law|news)_[a-z]+)\b/g)) assert.ok(names.has(tool), tool);
});

test('few enough and short enough to choose well from: at most 94 tools (大學選系 has 8 of them)', () => {
  assert.ok(TOOLS.length <= 94, `${TOOLS.length} tools`);
  assert.equal(names.size, TOOLS.length);
  const size = JSON.stringify(TOOLS.map(({ run, ...t }) => t)).length;
  assert.ok(size <= 90_000, `${size} characters`);
  assert.ok(INSTRUCTIONS.length <= 4000, `${INSTRUCTIONS.length} characters of instructions`);
  for (const t of TOOLS) {
    assert.ok(t.title && t.description.length >= 40 && t.description.length <= 900, `${t.name}: ${t.description.length}`);
    // (Every argument says what it is.)
    for (const [k, p] of Object.entries(t.inputSchema.properties || {})) assert.ok(p.description || p.enum, `${t.name}.${k}`);
  }
});

const finders = new Map([
  ['sports', async q => [{ kind: 'team', name: q, open: { tool: 'sports_team', args: {} } }]],
  ['words', async () => { throw new Error('down'); }]
]);
const tool = name => orbitTools({ tools: () => TOOLS, finders }).find(t => t.name === name);

test('orbit_guide: every app briefly, one in full, by any of its names', async () => {
  const all = await tool('orbit_guide').run({});
  assert.equal(all.apps.length, Object.keys(GUIDE).length);
  for (const name of ['sports', 'match', '運動']) assert.equal((await tool('orbit_guide').run({ app: name })).app, 'sports');
  const one = await tool('orbit_guide').run({ app: 'money' });
  assert.ok(one.tools.some(t => t.tool === 'money_add' && t.changesData));
  assert.throws(() => tool('orbit_guide').run({ app: 'bank' }), /One of/);
});

test('orbit_search: each hit says its app and the tool that opens it; an app that is down is named', async () => {
  const out = await tool('orbit_search').run({ query: '示範隊' }, {});
  assert.deepEqual(out.hits, [{ app: 'sports', kind: 'team', name: '示範隊', open: { tool: 'sports_team', args: {} } }]);
  assert.deepEqual(out.couldNotSearch, ['words']);
  await assert.rejects(() => tool('orbit_search').run({ query: ' ' }, {}));
  await assert.rejects(() => tool('orbit_search').run({ query: 'x', app: 'money' }, {}));
});

test('every tool an app’s FEATURES.md names for a connected AI is there', t => {
  // (The apps' own tests check each line has one; here the names, where the repos are side by side.)
  let read = 0;
  for (const app of ['Sports', 'Transit', 'Weather', 'Class', 'Money', 'News', 'Words', 'Beats', 'Law', 'Securities']) {
    const at = new URL(`../../Orbit-${app}/FEATURES.md`, import.meta.url);
    if (!existsSync(at)) continue;
    for (const [, says] of readFileSync(at, 'utf8').matchAll(/ · AI: (.+)$/gm)) {
      if (says === 'screen') continue;
      read++;
      for (const [name] of says.matchAll(new RegExp(`\\b${app.toLowerCase()}_[a-z_]+`, 'g'))) assert.ok(names.has(name), `${app}: ${name}`);
      if (!says.startsWith('app, ')) for (const name of says.split(' ')) assert.ok(names.has(name), `${app}: ${name}`);
    }
  }
  if (!read) t.skip('no app beside this repo');
});

test('orbit_today: only what the day has, each part from its own tool; one that is down is named', async () => {
  const answers = {
    class_timetable: { dayOff: '', lessons: [{ time: '08:10–09:00', subject: '數學' }] },
    class_todos: { todos: [{ subject: '數學', text: '習作', kindName: '作業', due: '2026-12-19' }, { text: '遠的', due: '2027-01-30' }], countdowns: [{ name: '段考', daysLeft: 9 }] },
    weather_forecast: { for: '家', summary: '多雲', advice: ['帶傘', 'b', 'c', 'd'] },
    sports_day: { picks: [], leagues: [{ games: [{ league: 'epl', leagueName: '英超', time: '20:30', home: { id: '360', name: '曼聯' }, away: { id: '1', name: '甲' }, channels: [{ service: '愛爾達', yours: true }] }, { league: 'nba', home: { id: '360' }, away: { id: '2' } }] }] },
    sports_follows: { following: [{ league: 'epl', id: '360' }] },
    transit_saved: { note: 'Nothing saved in Orbit Transit yet.' },
    money_summary: { spending: 0, spends: 0, coming: { repeats: [] } }
  };
  const asked = [];
  const fake = [...TOOLS.map(t => ({ ...t, run: async a => (asked.push([t.name, a]), answers[t.name] || Promise.reject(new Error('down'))) }))];
  const run = a => orbitTools({ tools: () => fake, finders }).find(t => t.name === 'orbit_today').run(a, { deps: { now: () => Date.parse('2026-12-18T02:00:00Z') } });
  const out = await run({});
  assert.equal(out.now, '10:00');
  assert.deepEqual(out.class, { lessons: ['08:10–09:00 數學'], due: [{ what: '數學 習作', kind: '作業', due: '2026-12-19' }], countdowns: ['段考: 9 天'] });
  assert.equal(out.sports.length, 1);
  assert.deepEqual(out.sports[0].channels, ['愛爾達（你有）']);
  assert.ok(!('transit' in out) && !('money' in out));
  assert.deepEqual(out.couldNotRead, ['words']);
  asked.length = 0;
  await run({ date: 'tomorrow' });
  assert.ok(asked.some(([n, a]) => n === 'weather_forecast' && a.date === '2026-12-19'));
  assert.ok(!asked.some(([n]) => n === 'money_summary'));
});

test('ready-made prompts name tools that exist; what’s needed is asked for', () => {
  for (const p of PROMPTS) {
    const text = p.say({ to: '示範公園' });
    for (const [name] of text.matchAll(/\b[a-z]+_[a-z]+\b/g)) assert.ok(names.has(name), name);
  }
  assert.match(promptOf('get_there', { to: '示範公園' }).messages[0].content.text, /示範公園/);
  assert.throws(() => promptOf('get_there', {}), /to is needed/);
  assert.throws(() => promptOf('nope'), /Unknown/);
});

test('the page for a browser: the address, every app, whole questions, nothing outside its policy', async () => {
  const res = doorPage('https://mcp.example.com');
  const html = await res.text();
  assert.match(html, /<code id="a">https:\/\/mcp\.example\.com<\/code>/);
  for (const g of Object.values(GUIDE)) assert.ok(html.includes(g.name));
  assert.ok(html.includes('做一首 80 BPM 的 lofi。') && !html.includes('Make me five'));
  assert.match(res.headers.get('Content-Security-Policy'), /default-src 'none'/);
});
