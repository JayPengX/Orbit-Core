// /flight (flight.js) and the sphere math it shares with Orbit Class (kit/flight.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { distKm, bearing, along, gcLine, etaMin, onRoute, aheadOf, landedFix, turn } from '../kit/flight.mjs';
import { choose } from '../kit/flight.mjs';
import { candidates, flightOf, pickFlights, trackFlight, handleFlight, poolNow, inPool, AREAS } from '../flight.js';

const TPE = { lat: 25.0777, lon: 121.233 };
const NRT = { lat: 35.7647, lon: 140.386 };
const SEA = { lat: 47.449, lon: -122.309 };

test('distances and bearings on the sphere', () => {
  assert.ok(Math.abs(distKm(TPE, NRT) - 2180) < 30);
  assert.ok(Math.abs(bearing(TPE, NRT) - 50) < 5);
  assert.equal(turn(350, 10), 20);
  const mid = along(TPE, NRT, 0.5);
  assert.ok(Math.abs(distKm(TPE, mid) - distKm(mid, NRT)) < 1);
});

test('a Pacific crossing is one continuous line, not back across the world', () => {
  const line = gcLine(SEA, TPE, 32);
  for (let i = 1; i < line.length; i++) assert.ok(Math.abs(line[i][1] - line[i - 1][1]) < 30);
  assert.ok(line.at(-1)[1] < -180);
});

test('time left: the distance at its speed plus the approach', () => {
  // 450 knots (833 km/h), 833 km out: an hour, plus 8 minutes in.
  const p = along(NRT, TPE, 1 - 833 / distKm(NRT, TPE));
  assert.ok(Math.abs(etaMin(p, TPE, 450) - 68) < 1);
  // Close in, the approach shrinks with the distance.
  assert.ok(etaMin(along(NRT, TPE, 0.999), TPE, 200) < 4);
});

test('a route fits the plane only between the airports, heading for the second', () => {
  const p = along(TPE, NRT, 0.4);
  assert.equal(onRoute(p, bearing(p, NRT), TPE, NRT), true);
  // Flying the other way: another day's route on the same callsign.
  assert.equal(onRoute(p, bearing(p, TPE), TPE, NRT), false);
  // Far off the line between them.
  assert.equal(onRoute(SEA, bearing(SEA, NRT), TPE, NRT), false);
  // Circling close in: any heading.
  const near = along(TPE, NRT, 0.98);
  assert.equal(onRoute(near, 200, TPE, NRT), true);
});

test('between fixes the plane flies on, never past the airport', () => {
  const fix = { ...along(TPE, NRT, 0.5), gs: 450, track: bearing(along(TPE, NRT, 0.5), NRT) };
  const later = aheadOf(fix, NRT, 10 * 60_000);
  assert.ok(Math.abs(distKm(fix, later) - 450 * 1.852 / 6) < 2);
  assert.deepEqual(aheadOf(fix, NRT, 10 * 3_600_000), { lat: NRT.lat, lon: NRT.lon });
  assert.equal(landedFix({ ...NRT, gs: 20 }, NRT), true);
  assert.equal(landedFix({ ...fix, ground: false }, NRT), false);
  assert.equal(landedFix({ ...fix, ground: true }, NRT), true);
});

const now = 1_800_000_000_000;
const plane = (hex, flight, p, extra = {}) => ({ hex, flight: `${flight} `, lat: p.lat, lon: p.lon, gs: 450, track: 50, alt_baro: 35000, seen_pos: 2, t: 'A321', r: 'B-1', ...extra });

test('only airliners in the air, seen just now, once each', () => {
  const p = along(TPE, NRT, 0.5);
  const list = candidates([[plane('aaaaaa', 'EVA190', p), plane('aaaaaa', 'EVA190', p), plane('bbbbbb', 'N123AB', p), plane('cccccc', 'CAL100', p, { alt_baro: 'ground', gs: 10 }), plane('dddddd', 'CAL102', p, { seen_pos: 120 })], null], now);
  assert.deepEqual(list.map(x => x.hex), ['aaaaaa']);
});

const route = (no, from, to, icao = no.slice(0, 2)) => ({ no, airline: { name: icao, iata: icao, icao }, from: { iata: from.iata, lat: from.lat, lon: from.lon, city: '' }, to: { iata: to.iata, lat: to.lat, lon: to.lon, city: '' } });
const at = (min, toIata, airline, hex = `${toIata}${airline}`.toLowerCase()) => ({ hex, cs: `${airline}1`, airline: { icao: airline }, to: { iata: toIata }, eta: now + min * 60_000 });

test('picks: closest landing first, one per destination and airline, never none while planes are up', () => {
  const list = [at(25, 'NRT', 'EVA'), at(26, 'NRT', 'CAL'), at(24, 'HKG', 'EVA'), at(27, 'ICN', 'KAL'), at(23, 'BKK', 'THA'), at(40, 'SIN', 'SIA'), at(90, 'LAX', 'UAL')];
  const out = choose(list, 25, now, 4);
  // (HKG is EVA's again: other airlines first; then SIN, further away.)
  assert.deepEqual(out.map(f => f.to.iata), ['NRT', 'ICN', 'BKK', 'HKG']);
  assert.deepEqual(choose([at(90, 'NRT', 'EVA')], 25, now).map(f => f.to.iata), ['NRT']);
  assert.deepEqual(choose([at(0.5, 'NRT', 'EVA')], 25, now), []);
  // Some land about then: only those, never a 40- or 90-minute flight below them.
  assert.deepEqual(choose(list, 25, now).map(f => f.to.iata), ['NRT', 'ICN', 'BKK', 'HKG']);
  // None does: the nearest three.
  assert.deepEqual(choose([at(60, 'NRT', 'EVA'), at(70, 'HKG', 'CAL'), at(80, 'ICN', 'KAL'), at(90, 'BKK', 'THA')], 25, now).map(f => f.to.iata), ['NRT', 'HKG', 'ICN']);
  // A whole flight (just off the ground) before the end of a long one landing as close.
  const hop = { ...at(26, 'KHH', 'UIA'), from: TPE, to: { iata: 'KHH', lat: 22.57, lon: 120.35 }, fix: along(TPE, { lat: 22.57, lon: 120.35 }, 0.1) };
  const tail = { ...at(25, 'NRT', 'JAL'), from: SEA, to: { iata: 'NRT', ...NRT }, fix: along(SEA, NRT, 0.95) };
  assert.equal(choose([tail, hop], 25, now)[0].to.iata, 'KHH');
});

test('a plane takes its route only if it fits', () => {
  const p = along(TPE, NRT, 0.6);
  const [c] = candidates([[plane('aaaaaa', 'EVA190', p, { track: bearing(p, NRT) })]], now);
  const f = flightOf(c, route('BR190', { iata: 'TPE', ...TPE }, { iata: 'NRT', ...NRT }), now);
  assert.equal(f.no, 'BR190');
  assert.ok(Math.abs((f.eta - c.fix.at) / 60_000 - etaMin(p, NRT, 450)) < 0.1);
  assert.equal(flightOf(c, route('BR190', { iata: 'NRT', ...NRT }, { iata: 'TPE', ...TPE }), now), null);
});

// Sources faked: one plane 25 minutes out of NRT over each area's list.
function fakeFetch({ routes = true, areas = true } = {}) {
  const p = along(TPE, NRT, 1 - (450 * 1.852 * (17 / 60)) / distKm(TPE, NRT));
  const calls = [];
  const fn = async url => {
    calls.push(url);
    if (/adsb\.lol\/v2\/point/.test(url)) return areas ? new Response(JSON.stringify({ ac: [plane('abc123', 'EVA190', p, { track: bearing(p, NRT) })] })) : new Response('', { status: 503 });
    if (/adsb\.fi/.test(url)) return new Response('', { status: 503 });
    if (/adsbdb/.test(url)) return routes ? new Response(JSON.stringify({ response: { flightroute: { callsign_iata: 'BR190', airline: { name: 'EVA Air', iata: 'BR', icao: 'EVA' }, origin: { iata_code: 'TPE', municipality: 'Taipei', latitude: TPE.lat, longitude: TPE.lon }, destination: { iata_code: 'NRT', municipality: 'Tokyo', latitude: NRT.lat, longitude: NRT.lon } } } })) : new Response('', { status: 404 });
    if (/adsb\.lol\/v2\/hex/.test(url)) return new Response(JSON.stringify({ ac: [plane('abc123', 'EVA190', p)] }));
    return new Response('', { status: 404 });
  };
  return { fn, calls, p };
}

test('picking: a plane read round the areas, its route looked up and fitted', async () => {
  const { fn } = fakeFetch();
  const out = await pickFlights(25, { fetchFn: fn, now });
  assert.equal(out.length, 1);
  assert.equal(out[0].no, 'BR190');
  assert.equal(out[0].to.iata, 'NRT');
  assert.ok(Math.abs((out[0].eta - now) / 60_000 - 25) < 1);
  assert.ok(AREAS.tpe);
});

test('no source answering is a failure, not "no planes"', async () => {
  assert.equal(await pickFlights(25, { fetchFn: fakeFetch({ areas: false }).fn, now }), null);
  assert.deepEqual(await pickFlights(25, { fetchFn: fakeFetch({ routes: false }).fn, now }), []);
});

test('following: the latest fix, or null once out of range', async () => {
  const { fn, p } = fakeFetch();
  const fix = await trackFlight('abc123', { fetchFn: fn, now });
  assert.equal(fix.lat, p.lat);
  assert.equal(fix.at, now - 2000);
  const gone = async () => new Response(JSON.stringify({ ac: [] }));
  assert.equal(await trackFlight('abc123', { fetchFn: gone, now }), null);
});

test('the route: a session, sane minutes and a real hex', async () => {
  const req = q => new Request(`https://api.example/flight?${q}`);
  const opts = { session: { s: 'x' }, limited: () => false, fetchFn: fakeFetch().fn };
  assert.equal((await handleFlight(req('min=25'), {}, { ...opts, session: null })).status, 401);
  assert.equal((await handleFlight(req('min=0'), {}, opts)).status, 400);
  assert.equal((await handleFlight(req('min=6000'), {}, opts)).status, 400);
  assert.equal((await handleFlight(req('min=5'), {}, opts)).status, 200);
  assert.equal((await handleFlight(req('hex=zzz'), {}, opts)).status, 400);
  assert.equal((await handleFlight(req('min=25'), {}, { ...opts, limited: () => true })).status, 429);
  const ok = await handleFlight(req('min=25'), {}, opts);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).flights[0].no, 'BR190');
});

test('a source that hangs is left out within the budget, never waited on', async () => {
  const { fn } = fakeFetch();
  // adsb.lol hangs (until its timeout); adsb.fi answers like adsb.lol would.
  const hang = async (url, init) => {
    if (/adsb\.lol/.test(url)) return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('timeout'))));
    if (/adsb\.fi/.test(url)) return fn(url.replace('opendata.adsb.fi/api/v2/lat/', 'api.adsb.lol/v2/point/'), init);
    return fn(url, init);
  };
  const t0 = Date.now();
  const out = await pickFlights(25, { fetchFn: hang, now });
  assert.equal(out[0].no, 'BR190');
  assert.ok(Date.now() - t0 < 1000);
});

// R2's copy, as GitHub Actions writes it (tools/flight-pool.mjs).
const r2 = pool => ({ get: async key => (key === 'flight/pool.json' && pool ? { json: async () => pool } : null) });
const up = (min, hex) => ({ hex, cs: 'EVA1', no: 'BR1', airline: { icao: 'EVA' }, from: { iata: 'TPE', ...TPE }, to: { iata: 'NRT', ...NRT }, fix: along(TPE, NRT, 0.5), eta: now + min * 60_000 });

test('the pool: R2 copy while young, no source asked', async () => {
  const { fn, calls } = fakeFetch();
  const pool = await poolNow({ fetchFn: fn, now, data: r2({ at: now - 5 * 60_000, flights: [up(30, 'aaaaaa'), up(-5, 'bbbbbb')] }) });
  assert.deepEqual(pool.map(f => f.hex), ['aaaaaa']);
  assert.equal(calls.length, 0);
});

test('the pool: an old R2 copy is built over, and answers when the build fails', async () => {
  const old = r2({ at: now - 60 * 60_000, flights: [up(30, 'aaaaaa')] });
  assert.equal((await poolNow({ fetchFn: fakeFetch().fn, now, data: old }))[0].no, 'BR190');
  assert.deepEqual((await poolNow({ fetchFn: fakeFetch({ areas: false }).fn, now, data: r2({ at: now - 60 * 60_000, flights: [up(30, 'aaaaaa')] }) })).map(f => f.hex), ['aaaaaa']);
  // (All landed, or too old: a failure.)
  assert.equal(await poolNow({ fetchFn: fakeFetch({ areas: false }).fn, now, data: r2({ at: now - 60 * 60_000, flights: [up(0.5, 'aaaaaa')] }) }), null);
  assert.equal(await poolNow({ fetchFn: fakeFetch({ areas: false }).fn, now, data: r2({ at: now - 5 * 3_600_000, flights: [up(30, 'aaaaaa')] }) }), null);
});

test('?pool=1 answers the R2 copy when every source fails', async () => {
  const req = new Request('https://api.example/flight?pool=1');
  const live = { ...up(0, 'aaaaaa'), eta: Date.now() + 30 * 60_000 };
  const res = await handleFlight(req, {}, { session: { s: 'x' }, limited: () => false, fetchFn: fakeFetch({ areas: false }).fn, data: r2({ at: Date.now() - 2 * 3_600_000, flights: [live] }) });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).flights.map(f => f.hex), ['aaaaaa']);
});

test('the pool kept fresh: flight.yml started when R2\'s pool is 10 minutes old, never twice in 10 minutes (GitHub\'s own timer ran every 4–9 hours)', async () => {
  const { keepPool } = await import('../flight.js');
  const m = new Map();
  let uploaded = null;
  const env = { GH_ACTIONS_TOKEN: 't', RATE_LIMIT_KV: { get: async k => m.get(k) ?? null, put: async (k, v) => void m.set(k, v) }, DATA: { head: async () => (uploaded ? { uploaded: new Date(uploaded) } : null) } };
  const calls = [];
  const gh = async (url, init) => (calls.push([init.method, url.replace('https://api.github.com/repos/JayPengX/', '')]), new Response(null, { status: 204 }));
  const now = Date.parse('2026-11-17T08:00:00Z');
  uploaded = now - 5 * 60_000;
  assert.deepEqual(await keepPool(env, now, gh), { age: 5 });
  assert.equal(calls.length, 0);
  uploaded = now - 4 * 3_600_000;
  assert.deepEqual(await keepPool(env, now, gh), { started: true, age: 240, pool: { failed: '240 min old' } });
  assert.deepEqual(calls, [['POST', 'Orbit-Core/actions/workflows/flight.yml/dispatches']]);
  // Ten minutes on, the run still on its way: not started again until 10 minutes have passed.
  assert.deepEqual(await keepPool(env, now + 5 * 60_000, gh), { age: 245 });
  assert.equal((await keepPool(env, now + 10 * 60_000, gh)).started, true);
  // No pool at all: started too.
  uploaded = null;
  assert.equal((await keepPool(env, now + 30 * 60_000, gh)).started, true);
  // Twenty minutes old: started, nothing wrong said (past an hour, the admin's jobs say the runs fail).
  uploaded = now + 40 * 60_000;
  assert.deepEqual(await keepPool(env, now + 60 * 60_000, gh), { started: true, age: 20 });
  assert.deepEqual(await keepPool({}, now, gh), { off: 'no token' });
});

test('the pool keeps long-haul planes too (any focus length, 12-28)', () => {
  const t = Date.now();
  assert.equal(inPool({ eta: t + 12 * 3_600_000 }, t), true);
  assert.equal(inPool({ eta: t + 19.5 * 3_600_000 }, t), true);
  assert.equal(inPool({ eta: t + 21 * 3_600_000 }, t), false);
  assert.equal(inPool({ eta: t - 1 }, t), false);
  assert.equal(inPool(null, t), false);
});
