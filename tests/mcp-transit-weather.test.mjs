// Orbit Transit and Weather for the AI apps (mcp/transit.js, mcp/weather.js): what's looked up is the
// apps' own code's answer (their ask.mjs, tested there); here, what the door sends them and what it changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAppTools } from '../mcp-apps.js';
import { PLANS } from '../mcp/transit.js';
import { pack, formatOf } from '../mcp.js';
import { unpack } from '../privacy-mail.js';

const T0 = Date.parse('2026-12-20T04:00:00Z');
const ITEM = { id: 'i1', city: 'Taipei', routeUID: 'TPE1', route: '示範1', dir: 0, stopUID: 'S1', stop: '示範國中', headsign: '示範公園' };
function rig(seed, { docId = 'someone', n = 0 } = {}) {
  const docs = new Map(Object.entries(seed));
  const asked = [];
  const answers = {
    point: ({ place }) => ({ name: '示範公園', lat: 25.03, lon: 121.56, address: `臺北市信義區示範路（${place.name}）` }),
    places: () => ({ places: [{ name: '示範公園', lat: 25.03, lon: 121.56 }] }),
    busStop: () => structuredClone(ITEM),
    passes: () => ({ passes: [{ id: 'kbnt', name: '基北北桃', price: 1200 }, { id: 'thhm', name: '桃竹竹苗', price: 1200 }] })
  };
  const { tools, finders } = makeAppTools({
    appName: id => id,
    pack,
    formatOf,
    readApp: async (ctx, app) => ({ doc: { exists: docs.has(app), updateTime: 'u' }, text: docs.get(app) ?? '', value: docs.has(app) ? await unpack(docs.get(app)) : null }),
    writeApp: async (ctx, app, doc, t) => (docs.set(app, t), 'u2')
  });
  let clock = T0;
  let days = n;
  const ctx = { env: {}, docId, deps: { now: () => (clock += 10), sha256Hex: async s => Buffer.from(s).toString('hex').padEnd(64, '0'), countDay: async () => ++days, weatherTowns: () => [['臺北市', '信義區', 25.03, 121.57]], ask: async (env, slug, app, q, args) => (asked.push([`${slug}.${q}`, args]), answers[q] ? answers[q](args) : { q }) } };
  const call = async (name, args = {}) => {
    try {
      return await tools.find(t => t.name === name).run(args, ctx);
    } catch (e) {
      return { error: e.message };
    }
  };
  return { call, asked, finders, ctx, saved: async app => unpack(docs.get(app)), tick: ms => (clock += ms) };
}
const transit = `t1:${JSON.stringify({ v: 1, groups: [], places: [{ id: 'p1', name: '家', icon: 'home', lat: 25.01, lon: 121.51 }, { id: 'p2', name: '示範高中', icon: 'school', lat: 25.04, lon: 121.55 }], saved: [{ id: 's1', name: '上學', from: { name: '家', lat: 25.01, lon: 121.51 }, to: { name: '示範高中', lat: 25.04, lon: 121.55 }, time: '07:30', by: 'arrive', days: [1] }], prefs: { modes: { bike: false }, tpass: 'kbnt', ebike: true }, t: 5 })}`;

test('a trip: saved places by name, the person’s own modes and TPASS, never whose they are', async () => {
  const r = rig({ transit }, { docId: 'plan-a' });
  await r.call('transit_plan', { from: '家', to: '台北101', time: '18:00', by: 'arrive' });
  const [q, a] = r.asked[0];
  assert.equal(q, 'transit.plan');
  assert.deepEqual([a.from.lat, a.to, a.time, a.by, a.modes.bike, a.tpass, a.ebike], [25.01, { name: '台北101' }, '18:00', 'arrive', false, 'kbnt', true]);
  assert.ok(!JSON.stringify(a).includes('plan-a'));
  // A saved trip by its name brings its start and its time; one way alone when asked.
  await r.call('transit_plan', { to: '上學' });
  assert.deepEqual([r.asked[1][1].from.name, r.asked[1][1].time, r.asked[1][1].by], ['家', '07:30', 'arrive']);
  await r.call('transit_plan', { from: '25.0,121.5', to: '家', modes: ['bus'] });
  assert.deepEqual([r.asked[2][1].from.lat, r.asked[2][1].modes.bus, r.asked[2][1].modes.tra], [25, true, false]);
  assert.match((await r.call('transit_plan', { to: '台北101' })).error, /Where does the trip start.*家/);
});

test('trips are planned so many a minute and a day a person', async () => {
  const r = rig({ transit }, { docId: 'plan-b' });
  for (let i = 0; i < PLANS.minute; i++) assert.ok(!(await r.call('transit_plan', { from: '家', to: '示範高中' })).error);
  assert.match((await r.call('transit_plan', { from: '家', to: '示範高中' })).error, /a minute/);
  assert.equal(r.asked.length, PLANS.minute, 'past it, nothing is asked');
  assert.ok(!(await rig({ transit }, { docId: 'plan-c' }).call('transit_plan', { from: '家', to: '示範高中' })).error, 'another person’s are theirs');
  assert.match((await rig({ transit }, { docId: 'plan-d', n: PLANS.day }).call('transit_plan', { from: '家', to: '示範高中' })).error, /today/);
});

test('buses, trains, metro, near and notices: asked in the app’s own words', async () => {
  const r = rig({ transit });
  await r.call('transit_bus', { route: '307', stop: '西門' });
  assert.deepEqual(r.asked[0], ['transit.bus', { route: '307', near: { lat: 25.01, lon: 121.51 }, stop: '西門' }]);
  await r.call('transit_rail', { from: '台北', to: '台中', date: 'tomorrow', system: 'hsr' });
  assert.deepEqual([r.asked[1][0], r.asked[1][1].date, r.asked[1][1].sys], ['transit.rail', '2026-12-21', 'hsr']);
  await r.call('transit_rail', { metro: true, from: '淡水', to: '大安' });
  assert.deepEqual([r.asked[2][0], r.asked[2][1].station, r.asked[2][1].to], ['transit.metro', '淡水', '大安']);
  await r.call('transit_near', { place: '示範高中', show: ['bike'] });
  assert.deepEqual([r.asked[3][0], r.asked[3][1].place.lat, r.asked[3][1].show], ['transit.near', 25.04, ['bike']]);
  await r.call('transit_near', { notices: true });
  assert.equal(r.asked[4][0], 'transit.notices');
  assert.match((await r.call('transit_near', {})).error, /Give place/);
  assert.equal((await r.finders.get('transit')('307', r.ctx))[0].open.tool, 'transit_bus');
  assert.equal((await r.finders.get('transit')('示範', r.ctx))[0].kind, 'saved place');
});

test('places, trips, stops and settings changed as the app keeps them', async () => {
  const r = rig({ transit });
  assert.match((await r.call('transit_place_add', { at: '示範路1號', name: '圖書館' })).saved.address, /示範路/);
  await r.call('transit_place_add', { place: '高中', name: '示範國中' });
  await r.call('transit_trip_add', { trip: '上學', time: '07:10', days: [1, 2] });
  await r.call('transit_stop_follow', { route: '示範1', stop: '示範國中' });
  assert.match((await r.call('transit_stop_follow', { route: '示範1', stop: '示範國中' })).error, /already/);
  await r.call('transit_prefs_set', { tpass: '桃竹竹苗 TPASS', bike: true });
  let v = await r.saved('transit');
  assert.deepEqual(v.places.map(p => p.name), ['家', '示範國中', '圖書館']);
  assert.deepEqual([v.saved[0].time, v.saved[0].by, v.saved[0].days, v.saved[0].to.name], ['07:10', 'arrive', [1, 2], '示範高中']);
  assert.deepEqual([v.groups[0].items[0].stopUID, v.prefs.tpass, v.prefs.modes.bike], ['S1', 'thhm', true]);
  await r.call('transit_stop_follow', { route: '示範1', stop: '示範國中', remove: true });
  await r.call('transit_prefs_set', { tpass: 'none' });
  v = await r.saved('transit');
  assert.deepEqual([v.groups[0].items, v.prefs.tpass], [[], '']);
  assert.match((await r.call('transit_prefs_set', { tpass: '火星' })).error, /基北北桃/);
});

test('Weather: a pin by name, any place, a day, the person’s day by its places alone', async () => {
  const weather = `w1:${JSON.stringify({ pins: [{ id: 'a', name: '示範高中', lat: 25.04, lon: 121.55, days: [1], from: '07:30', to: '17:00', county: '臺北市', t: 5 }, { id: 'b', name: '家', home: true, lat: 25.01, lon: 121.51, t: 5 }], brief: '06:30', t: 5 })}`;
  const r = rig({ weather });
  await r.call('weather_forecast');
  await r.call('weather_forecast', { place: '墾丁', date: 'tomorrow' });
  await r.call('weather_forecast', { my_day: true });
  await r.call('weather_dayoff', { pin: '示範高中' });
  assert.deepEqual(r.asked, [
    ['weather.forecast', { name: '家', lat: 25.01, lon: 121.51 }],
    ['weather.forecast', { place: '墾丁', date: '2026-12-21' }],
    ['weather.plan', { pins: [{ name: '示範高中', lat: 25.04, lon: 121.55, days: [1], from: '07:30', to: '17:00' }, { name: '家', lat: 25.01, lon: 121.51, home: true }] }],
    ['weather.dayoff', { name: '示範高中', lat: 25.04, lon: 121.55 }]
  ]);
  const p = await r.call('weather_pin_add', { name: '公園', at: '示範公園' });
  assert.deepEqual([p.pinned.county, p.pinned.town], ['臺北市', '信義區']);
  await r.call('weather_pin_edit', { order: ['家', '公園'], morning: '06:00' });
  assert.deepEqual((await r.call('weather_pins')).pins.map(x => x.name), ['家', '公園', '示範高中']);
  const v = await r.saved('weather');
  assert.deepEqual([v.brief, v.st > 5], ['06:00', true]);
  assert.match((await r.call('weather_pin_edit', {})).error, /order, or morning/);
  assert.match((await rig({ weather: `w1:${JSON.stringify({ pins: [], t: 1 })}` }).call('weather_forecast')).error, /No place is pinned/);
});
