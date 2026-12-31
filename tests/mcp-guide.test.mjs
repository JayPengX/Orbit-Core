// The door for an AI that has never seen Orbit (mcp/guide.js, mcp/orbit.js): what it's told is true
// of the tools there are, short enough to choose from, and one search finds things in every app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS } from '../mcp.js';
import { GUIDE, INSTRUCTIONS } from '../mcp/guide.js';
import { orbitTools } from '../mcp/orbit.js';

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

test('few enough and short enough to choose well from: at most 92 tools (大學選系 has 8 of them)', () => {
  assert.ok(TOOLS.length <= 92, `${TOOLS.length} tools`);
  assert.equal(names.size, TOOLS.length);
  const size = JSON.stringify(TOOLS.map(({ run, ...t }) => t)).length;
  assert.ok(size <= 80_000, `${size} characters`);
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
