// Orbit Weather (weather.js): the sources' parsing, the blend, the advice,
// the cell cache and the key check, on real answers saved in
// tests/fixtures/weather/ (Taipei 101, 2026-10-02 evening), without network.
import test from 'node:test';
import { placedTitle } from '../push.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  airForecast, parseGoogleAir, googleAirBody,
  weatherStatus, handleWeather, scrub, cellOf, nearestStation, townIds, airArea, parseCwaTown, cwaAt, parseGoogleDay, parseGoogleHour,
  blend, buildCell, GOOGLE_DAILY_CALLS, parseVillage, whereIs, addAirReading, briefText, routeBrief, noticeWidth, NOTICE_LINE, NOTICE_LINES, rainPhrase, weatherCheck, noteRecent, cellForecast, FRESH_WAIT_MS, advise, adviceWindow, parseCwaWarnings, aqiLevel, uvLevel, num, DEFAULT_WEIGHTS
, popStep, keepJson, keptJson, KV_EVERY_MS, googleAllowed, googlePace, gridOf, keepPast, googleDayCap, googleToday, GOOGLE_MONTH_CALLS, aqfDays, parseAir, km } from '../weather.js';
import { STATIONS } from '../weather-stations.js';
import { twDay } from '../kit/format.mjs';
import { upstream as fixtureUpstream } from './fixtures/weather/upstream.mjs';

const fx = name => JSON.parse(readFileSync(new URL(`./fixtures/weather/${name}.json`, import.meta.url), 'utf8'));
const NOW = Date.parse('2026-10-02T11:46:00Z');
const env = { GOOGLE_WEATHER_KEY: 'g-secret-key-123', CWA_KEY: 'CWA-SECRET-0000', MOENV_KEY: 'moenv-key-0000' };
const answer = (status, body) => ({ ok: status < 400, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const memKv = () => {
  const store = new Map();
  return { store, get: async k => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) };
};

// Every upstream the Worker calls, answered from the fixtures (with the
// CWA key checked).
const upstream = (log = [], opts) => {
  const f = fixtureUpstream(log, opts);
  return async (url, o) => {
    if (url.includes('opendata.cwa.gov.tw')) assert.equal(new URL(url).searchParams.get('Authorization'), env.CWA_KEY);
    return f(url, o);
  };
};

test('cells round to 0.01°, about a kilometre', () => {
  assert.equal(cellOf(25.0339, 121.5645), '25.03,121.56');
  assert.equal(cellOf(25.035, 121.565), '25.04,121.57');
  assert.equal(cellOf(-0.004, 0), '0.00,0.00');
});

test('the station table finds the township and the nearest stations', () => {
  assert.ok(STATIONS.length > 1000);
  const s = nearestStation(25.034, 121.565, 'r');
  assert.equal(s.county, '臺北市');
  assert.ok(s.km < 3);
  assert.deepEqual(townIds('臺北市'), ['F-D0047-061', 'F-D0047-063']);
  assert.deepEqual(townIds('金門縣'), ['F-D0047-085', 'F-D0047-087']);
  assert.equal(townIds('東京都'), null);
  assert.equal(airArea('台北市'), '北部');
  assert.equal(airArea('花蓮縣'), '花東');
});

test('CWA township forecast: hourly temperature, 3-hour rain, the week by halves', () => {
  const t = parseCwaTown(fx('cwa-town-3d'), fx('cwa-town-1w'));
  assert.equal(t.town, '信義區');
  assert.ok(t.temp.length > 40 && t.pop.length > 20);
  const at = Date.parse('2026-10-02T19:00:00+08:00');
  assert.equal(cwaAt(t.pop, at), 40); // 18:00–21:00 interval
  assert.equal(typeof cwaAt(t.temp, at), 'number');
  const d = t.days['2026-10-03'];
  assert.ok(d.hi >= d.lo && d.popDay != null && d.popNight != null && d.uv != null);
  assert.equal(num('-99'), null);
  assert.equal(num('-99.0'), null);
  assert.equal(num('-3'), -3);
});

test('Google parsing: hours and days', () => {
  const h = parseGoogleHour(fx('google-hours').forecastHours[0]);
  assert.equal(h.t, Date.parse('2026-10-02T11:00:00Z'));
  assert.equal(h.pop, 20);
  assert.equal(h.condition.text, '陰');
  const d = parseGoogleDay(fx('google-days').forecastDays[0]);
  assert.equal(d.date, '2026-10-02');
  assert.equal(d.pop, 60);
  assert.equal(d.uvMax, 5);
  assert.equal(d.moon.phase, 'WANING_GIBBOUS');
  assert.ok(d.sunrise < d.sunset);
});

test('the blend weighs the sources that have a value', () => {
  assert.equal(blend({ google: 80, cwa: 50 }, { google: 0.6, cwa: 0.4 }), 68);
  assert.equal(blend({ google: 80, cwa: null }, { google: 0.6, cwa: 0.4 }), 80);
  assert.equal(blend({ google: null, cwa: null }, { google: 0.6, cwa: 0.4 }), null);
});

test('a whole cell from the three sources', async () => {
  const log = [];
  const e = { ...env, RATE_LIMIT_KV: memKv() };
  const { resp, parts, bySource, sources } = await buildCell(e, 25.034, 121.565, { fetchFn: upstream(log), now: NOW });
  assert.deepEqual(sources, { google: 'ok', cwa: 'ok', moenv: 'ok' });
  assert.equal(resp.partial, false);
  assert.equal(resp.cell, '25.03,121.57');
  assert.deepEqual(resp.place, { county: '臺北市', town: '信義區' });
  assert.equal(resp.hours.length, 240, 'hourly for 10 days');
  const h = resp.hours[0];
  assert.deepEqual(bySource.hours[0].pop, { google: 20, cwa: 40 });
  assert.equal(h.pop, 30, 'the blend (28) in steps of 10, as Taiwan reads a rain chance');
  assert.ok(resp.hours.every(x => x.pop == null || x.pop % 10 === 0) && resp.days.every(d => d.pop == null || d.pop % 10 === 0), 'every hour and day in steps of 10');
  assert.equal(resp.days.length, 10);
  assert.ok(bySource.days[1].pop.cwa != null);
  assert.ok(resp.now.station && resp.now.station.km < 5);
  assert.equal(resp.now.temp, resp.now.station.temp, 'a station 0.4 km away, measured within the hour');
  assert.equal(bySource.now.temp.google, 24.3);
  assert.ok(!resp.advice.find(x => x.kind === 'week')?.why.worst.startsWith('2026-10-02'), 'the week starts at the advice day');
  assert.ok(resp.now.gauge && resp.now.rain1h != null);
  assert.ok(resp.air && resp.air.aqi != null && resp.air.station.km < 5);
  assert.equal(resp.air.forecast.area, '北部');
  // MOENV's 4 days, then Google's air hours alone to 10/6; hourly to 96 hours.
  assert.deepEqual(resp.air.forecast.days.map(d => d.date), ['2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06']);
  assert.equal(resp.air.hourly.length, 96);
  assert.ok(resp.air.history.length >= 1, 'the station reading ends the history');
  assert.equal(resp.air.forecast.days[1].level, '普通');
  assert.ok(Array.isArray(resp.advice) && resp.advice.length > 0);
  assert.ok(parts.google && parts.cwa);
  // Google: current, 10 hour pages (the far ones on a first build), days; no alerts in Taiwan.
  assert.equal(log.filter(p => p.startsWith('/v1/')).length, 12);
  // And Google's air hours, once.
  assert.equal(log.filter(p => p.startsWith('air:')).length, 1);
  assert.equal(JSON.parse(e.RATE_LIMIT_KV.store.get('weather:google:2026-10-02')), 13);
  assert.ok(!JSON.stringify(resp).includes('gstatic'), 'no icon addresses');
  assert.ok(!log.some(p => p.includes('publicAlerts')));
});

test('one truth: the answer names no source and carries no second opinion', async () => {
  const kv = memKv();
  const waits = [];
  const resp = await cellForecast({ ...env, RATE_LIMIT_KV: kv }, { waitUntil: p => waits.push(p) }, 25.034, 121.565, { fetchFn: upstream(), now: NOW });
  await Promise.all(waits);
  const text = JSON.stringify(resp);
  for (const word of ['google', 'cwa', 'moenv', 'By"', 'split', 'weights', 'sources']) assert.ok(!text.toLowerCase().includes(word.toLowerCase()), word);
  // The breakdown is kept for scoring, in KV only.
  const entry = JSON.parse(kv.store.get('weather:cell:25.03,121.57'));
  assert.equal(entry.bySource.hours.length, 49, 'this hour and the next 48');
});

test('every source asked is given up on after a while: none can hold a forecast open', async () => {
  const signals = [];
  const f = upstream();
  const fetchFn = (url, o) => (signals.push(o?.signal), f(url, o));
  await buildCell({ ...env, RATE_LIMIT_KV: memKv() }, 25.034, 121.565, { fetchFn, now: NOW });
  await whereIs(25.03412, 121.56456, { fetchFn: async (url, o) => (signals.push(o?.signal), answer(404, '')), cache: null });
  assert.ok(signals.length > 3);
  assert.ok(signals.every(s => s instanceof AbortSignal));
});

test('a failing source: the others answer, the last good copy is used', async () => {
  const e = { ...env, RATE_LIMIT_KV: memKv() };
  const good = await buildCell(e, 25.034, 121.565, { fetchFn: upstream(), now: NOW });
  const ok = upstream();
  const googleDown = async url => (url.includes('googleapis') ? answer(500, 'down') : ok(url));
  const later = await buildCell(e, 25.034, 121.565, { fetchFn: googleDown, now: NOW + 3_600_000, prev: good });
  assert.equal(later.sources.google, 'stale');
  assert.equal(later.resp.partial, true);
  assert.equal(later.resp.hours.length, 240, 'the far hours kept');
  const cold = await buildCell({ ...env, RATE_LIMIT_KV: memKv() }, 25.034, 121.565, { fetchFn: googleDown, now: NOW });
  assert.equal(cold.sources.google, 'error');
  assert.ok(cold.resp.hours.length > 0, 'CWA alone still gives hours');
  assert.ok(cold.resp.days.length >= 5, 'and the week');
  assert.equal(cold.bySource.hours[0].pop.google, null);
});

test('abroad: Google only, with its alerts', async () => {
  const log = [];
  const ok = upstream(log);
  const f = async url => (url.includes('publicAlerts') ? answer(200, { weatherAlerts: [] }) : ok(url));
  const { resp, sources } = await buildCell({ ...env, RATE_LIMIT_KV: memKv() }, 35.68, 139.76, { fetchFn: f, now: NOW });
  assert.equal(sources.cwa, 'n/a');
  assert.equal(resp.partial, false);
  assert.equal(resp.place, null);
  assert.equal(resp.air, null);
  assert.ok(!log.some(p => p.includes('datastore') || p.includes('api/v2')));
});

test('the cell cache: fresh from KV; an old one refreshed, its answer if in within FRESH_WAIT_MS, else the old copy and the refresh behind', async () => {
  const kv = memKv();
  const e = { ...env, RATE_LIMIT_KV: kv };
  let calls = 0;
  let slow = 0;
  const ok = upstream();
  const f = async url => (calls++, slow && (await new Promise(r => setTimeout(r, slow))), ok(url));
  const first = [];
  await cellForecast(e, { waitUntil: p => first.push(p) }, 25.034, 121.565, { fetchFn: f, now: NOW });
  await Promise.all(first);
  const n = calls;
  const again = await cellForecast(e, null, 25.034, 121.565, { fetchFn: f, now: NOW + 10 * 60_000 });
  assert.equal(calls, n);
  assert.equal(again.cached, true);
  // An hour on, the sources quick: the new answer itself.
  const fresh = await cellForecast(e, { waitUntil: () => {} }, 25.034, 121.565, { fetchFn: f, now: NOW + 60 * 60_000 });
  assert.ok(!fresh.refreshing && !fresh.cached);
  assert.equal(fresh.at, NOW + 60 * 60_000);
  assert.ok(calls > n);
  // Two hours on, the sources slow: the copy it has after FRESH_WAIT_MS, the refresh behind.
  slow = FRESH_WAIT_MS + 500;
  const waits = [];
  const t0 = Date.now();
  let followed = null;
  const old = await cellForecast(e, { waitUntil: p => waits.push(p) }, 25.034, 121.565, { fetchFn: f, now: NOW + 120 * 60_000, follow: job => (followed = job) });
  assert.ok(Date.now() - t0 < FRESH_WAIT_MS + 400);
  assert.equal(old.refreshing, true);
  assert.equal(old.at, NOW + 60 * 60_000);
  // (The request that asked can follow the refresh: the new answer when it's in.)
  assert.equal((await followed).at, NOW + 120 * 60_000);
  await Promise.all(waits);
  assert.equal(JSON.parse(kv.store.get('weather:cell:25.03,121.57')).at, NOW + 120 * 60_000);
});

test('a national list past its time: the kept copy at once, the new one made behind the answer', async () => {
  const kv = memKv();
  const e = { ...env, RATE_LIMIT_KV: kv };
  const ok = upstream();
  let slow = 0;
  let moenv = 0;
  const f = async (url, init) => (String(url).includes('aqx_p_432') && (moenv++, slow && (await new Promise(r => setTimeout(r, slow)))), ok(url, init));
  const first = [];
  await cellForecast(e, { waitUntil: p => first.push(p) }, 25.034, 121.565, { fetchFn: f, now: NOW });
  await Promise.all(first);
  // Half an hour on (MOENV's sites are kept 20 minutes), MOENV slow: another cell isn't held up by it.
  slow = 3000;
  const waits = [];
  const t0 = Date.now();
  const other = await cellForecast(e, { waitUntil: p => waits.push(p) }, 25.06, 121.52, { fetchFn: f, now: NOW + 30 * 60_000 });
  assert.ok(Date.now() - t0 < 1500, `waited ${Date.now() - t0} ms`);
  assert.ok(other.air);
  assert.equal(moenv, 2);
  await Promise.all(waits);
  assert.equal(JSON.parse(kv.store.get('weather:moenv:aqi')).at, NOW + 30 * 60_000);
});

test('a cell nobody has: the near answer at once, the far hours and air forecast behind it', async () => {
  const kv = memKv();
  const e = { ...env, RATE_LIMIT_KV: kv };
  const log = [];
  const ok = upstream();
  const f = async (url, init) => (log.push(String(url)), ok(url, init));
  const waits = [];
  const quick = await cellForecast(e, { waitUntil: p => waits.push(p) }, 25.034, 121.565, { fetchFn: f, now: NOW });
  const google = () => log.filter(u => u.includes('weather.googleapis.com')).length;
  const air = () => log.filter(u => u.includes('airquality.googleapis.com')).length;
  // Current, two hour pages, the days: the answer, with the rest to come.
  assert.equal(google(), 4);
  assert.equal(air(), 0);
  assert.equal(quick.more, true);
  assert.equal(quick.refreshing, true);
  assert.ok(quick.hours.length >= 47 && quick.days.length === 10 && quick.now.temp != null);
  // Asked again before it's whole: the quick copy, still said to be coming, nothing fetched for it.
  const mid = await cellForecast(e, null, 25.034, 121.565, { fetchFn: async () => assert.fail('fetched'), now: NOW + 1000 });
  assert.equal(mid.more, true);
  await Promise.all(waits);
  // The far hours: the two near pages again for the chain, then 8; Google's air once.
  assert.equal(google(), 14);
  assert.equal(air(), 1);
  const whole = await cellForecast(e, null, 25.034, 121.565, { fetchFn: async () => assert.fail('fetched'), now: NOW + 30_000 });
  assert.ok(!whole.more && !whole.refreshing);
  assert.ok(whole.hours.length > quick.hours.length + 100, 'hours to day 10');
  assert.equal(whole.air.hourly.length, 96);
  assert.ok(!JSON.parse(kv.store.get('weather:cell:25.03,121.57')).quick, 'KV has the whole one');
});

test('advice: umbrella, sun window, wear, mask, by the thresholds', () => {
  const at = Date.parse('2026-10-03T07:00:00+08:00');
  const hour = (h, o) => ({ t: Date.parse(`2026-10-03T${String(h).padStart(2, '0')}:00:00+08:00`), temp: 24, feels: 24, uv: 0, pop: 10, ...o });
  const hours = Array.from({ length: 24 }, (_, h) => hour(h));
  hours[15] = hour(15, { pop: 70, feels: 33 });
  for (const h of [10, 11, 12, 13]) hours[h] = hour(h, { uv: 9, feels: 31 });
  const advice = advise({ hours, days: [], air: { aqi: 120, pm25: 40, level: '對敏感族群不健康', station: { name: '松山' } } }, at);
  const k = Object.fromEntries(advice.map(a => [a.kind, a]));
  assert.equal(k.umbrella.level, 'yes');
  assert.equal(k.umbrella.text, '帶傘：15時 70% 會下雨');
  assert.equal(k.sun.text, '防曬：10–14時 UV 9 過量');
  assert.equal(k.wear.level, 'sleeves');
  assert.equal(k.wear.why.layers, true);
  assert.ok(k.mask);
  assert.ok(!k.heat);
  // After school: tomorrow's window.
  assert.equal(adviceWindow(Date.parse('2026-10-03T18:00:00+08:00')).date, '2026-10-04');
  assert.equal(uvLevel(2), '低');
  assert.equal(uvLevel(11), '危險');
  assert.equal(aqiLevel(101), '對敏感族群不健康');
});

test('CWA warnings for the county', () => {
  const w = parseCwaWarnings(fx('cwa-warn'), '臺中市');
  assert.ok(w.length >= 1);
  assert.match(w[0].title, /特報$/);
  assert.equal(w[0].source, undefined);
  assert.ok(w[0].from < w[0].to);
});

test('/weather: a Orbit Pass session, a place or where the IP says', async () => {
  const e = { ...env, RATE_LIMIT_KV: memKv() };
  const get = (q, opts) => handleWeather(new Request('https://w.example/weather' + q), e, {}, '/weather', { fetchFn: upstream(), cf: undefined, session: { s: 'x' }, ...opts });
  assert.equal((await get('?lat=25.03&lon=121.56', { session: null })).status, 401);
  assert.equal((await get('?lat=x&lon=121.5')).status, 400);
  assert.equal((await get('?lat=25')).status, 400);
  assert.equal((await get('?lat=25.03&lon=121.56', { limited: () => true })).status, 429);
  const res = await get('?lat=25.034&lon=121.565');
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.place.town, '信義區');
  assert.deepEqual(j.located, { by: 'device' });
  const byIp = await (await get('?auto=1', { cf: { latitude: '25.0340', longitude: '121.5650', city: 'Taipei' } })).json();
  assert.deepEqual(byIp.located, { by: 'ip', city: 'Taipei' });
  assert.equal(byIp.place.town, '信義區');
  assert.equal((await get('?auto=1', { cf: {} })).status, 404);
  // A phone on Taiwan's clock behind a VPN abroad (2026-11-06): Taipei, never the VPN's city.
  const vpn = await (await get('?auto=1&tz=Asia%2FTaipei', { cf: { country: 'US', latitude: '37.77', longitude: '-122.42', city: 'San Francisco' } })).json();
  assert.deepEqual(vpn.located, { by: 'zone', city: 'Taipei' });
  assert.equal(vpn.place.town, '信義區');
});

// Our own tools' previews (the dev door) took nine of ten /weather asks on
// 2026-11-17, the same places again and again: Google's month went to them.
test("/weather from our own tools (the dev door): a cell's copy up to an hour old answers as it is; a person's is refreshed past 15 minutes", async () => {
  const e = { ...env, RATE_LIMIT_KV: memKv() };
  const waits = [];
  const ctx = { waitUntil: p => waits.push(p) };
  const log = [];
  const get = session => handleWeather(new Request('https://w.example/weather?lat=25.034&lon=121.565'), e, {}, '/weather', { fetchFn: upstream(log), cf: undefined, session, ctx });
  assert.equal((await get({ s: 'x' })).status, 200);
  await Promise.all(waits.splice(0));
  const google = () => log.splice(0).filter(u => /^\/v1\//.test(u)).length;
  google();
  const was = Date.now;
  const at = was() + 40 * 60_000;
  Date.now = () => at;
  try {
    assert.equal((await get({ s: 'dev', dev: true })).status, 200);
    await Promise.all(waits.splice(0));
    assert.equal(google(), 0, "the tools' ask: the copy as it is");
    assert.equal((await get({ s: 'x' })).status, 200);
    await Promise.all(waits.splice(0));
    assert.ok(google() > 0, "a person's: Google asked again");
  } finally {
    Date.now = was;
  }
});

test('/weather?lines=1: the quick answer, then the whole one on the same request; a whole cell, one line', async () => {
  const e = { ...env, RATE_LIMIT_KV: memKv() };
  const waits = [];
  const get = () => handleWeather(new Request('https://w.example/weather?lat=25.034&lon=121.565&lines=1'), e, {}, '/weather', { fetchFn: upstream(), cf: undefined, session: { s: 'x' }, ctx: { waitUntil: p => waits.push(p) } });
  const lines = (await (await get()).text()).trim().split('\n').map(l => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].more, true);
  assert.ok(!lines[1].more && !lines[1].refreshing && !lines[1].cached);
  assert.equal(lines[1].air.hourly.length, 96, 'the air forecast came with it');
  assert.ok(lines[1].hours.length > lines[0].hours.length, 'hours to day 10');
  assert.deepEqual(lines[1].located, { by: 'device' });
  assert.equal(lines[1].place.town, '信義區');
  await Promise.all(waits);
  const again = (await (await get()).text()).trim();
  assert.ok(!again.includes('\n'));
  assert.equal(JSON.parse(again).cached, true);
  assert.ok(!JSON.parse(again).more);
});

test('/weather?lines=1 to a phone that takes gzip: the same two lines, gzipped, the first readable before the second comes (Cloudflare compresses no x-ndjson: 156 KB went whole)', async () => {
  const { gunzipSync } = await import('node:zlib');
  const e = { ...env, RATE_LIMIT_KV: memKv() };
  const waits = [];
  const res = await handleWeather(new Request('https://w.example/weather?lat=25.034&lon=121.565&lines=1', { headers: { 'Accept-Encoding': 'gzip, deflate, br' } }), e, {}, '/weather', { fetchFn: upstream(), cf: undefined, session: { s: 'x' }, ctx: { waitUntil: p => waits.push(p) } });
  assert.equal(res.headers.get('Content-Encoding'), 'gzip');
  const r = res.body.getReader();
  const parts = [];
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    parts.push(value);
  }
  const lines = gunzipSync(Buffer.concat(parts)).toString().trim().split('\n').map(l => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].more, true);
  assert.ok(!lines[1].more && lines[1].air.hourly.length === 96);
  // The first part alone holds the whole first line.
  const { constants } = await import('node:zlib');
  assert.deepEqual(JSON.parse(gunzipSync(parts[0], { finishFlush: constants.Z_SYNC_FLUSH }).toString()), lines[0]);
  await Promise.all(waits);
});

test("Google's count: two asks of one refresh side by side both count, the newest written last", async () => {
  const store = new Map();
  let slow = 40;
  const kv = { store, get: async k => store.get(k) ?? null, put: async (k, v) => { const wait = slow; slow = 0; await new Promise(r => setTimeout(r, wait)); store.set(k, v); } };
  const e = { RATE_LIMIT_KV: kv };
  const waits = [];
  assert.deepEqual(await Promise.all([googleAllowed(e, NOW, 1, p => waits.push(p)), googleAllowed(e, NOW, 4, p => waits.push(p))]), [true, true]);
  await Promise.all(waits);
  assert.equal(Number(store.get('weather:google:2026-10-02')), 5);
  assert.equal(await googleAllowed(e, NOW, GOOGLE_DAILY_CALLS - 5), true);
  assert.equal(await googleAllowed(e, NOW, 1), false, 'the cap counts what this Worker has asked, not only what KV says yet');
});

test("a cell in a square another cell just asked Google for asks Google nothing", async () => {
  const kv = memKv();
  const e = { ...env, RATE_LIMIT_KV: kv };
  assert.equal(gridOf(25.034, 121.565), gridOf(25.041, 121.552));
  await buildCell(e, 25.034, 121.565, { fetchFn: upstream(), now: NOW });
  const used = Number(kv.store.get('weather:google:2026-10-02'));
  const log = [];
  const next = await buildCell(e, 25.041, 121.552, { fetchFn: upstream(log), now: NOW + 5 * 60_000 });
  assert.ok(!log.some(p => p.startsWith('/v1/')), 'Google not asked again');
  assert.equal(Number(kv.store.get('weather:google:2026-10-02')), used);
  assert.equal(next.sources.google, 'ok');
  assert.equal(next.resp.hours.length, 240, 'the far hours shared too');
  assert.ok(log.length > 0, 'CWA still asked for its own stations');
  // Past FRESH_MS: one cell's current conditions refresh serves both.
  const log2 = [];
  await buildCell(e, 25.041, 121.552, { fetchFn: upstream(log2), now: NOW + 20 * 60_000, prev: next });
  assert.equal(log2.filter(p => p.startsWith('/v1/')).length, 1);
  const log3 = [];
  await buildCell(e, 25.034, 121.565, { fetchFn: upstream(log3), now: NOW + 22 * 60_000 });
  assert.equal(log3.filter(p => p.startsWith('/v1/')).length, 0);
});

test("Google's extras keep to the day's pace; a forecast refresh may use the whole cap", async () => {
  const midnight = Date.parse('2026-10-02T16:00:00Z'); // 00:00 in Taipei
  assert.equal(googlePace(midnight), Math.floor(GOOGLE_DAILY_CALLS * 0.25));
  assert.ok(googlePace(midnight + 12 * 3_600_000) > googlePace(midnight + 6 * 3_600_000));
  assert.equal(googlePace(midnight - 1), GOOGLE_DAILY_CALLS - 1);
  const kv = memKv();
  const e = { RATE_LIMIT_KV: kv };
  const morning = midnight + 8 * 3_600_000;
  kv.store.set('weather:google:2026-10-03', String(googlePace(morning)));
  assert.equal(await googleAllowed(e, morning, 1, null, true), false, 'an extra waits for the pace');
  assert.equal(await googleAllowed(e, morning, 4), true, 'a forecast still asked');
});

test("Google's free month: the day's whole cap until 70% of it is used, then what's left spread over the days left, never past it (the owner, 2026-11-05: a busy day early on slows nothing)", async () => {
  assert.ok(GOOGLE_MONTH_CALLS + GOOGLE_DAILY_CALLS < 10_000, "a Pacific month (Taiwan's, 16 hours late) stays inside Google's free 10,000");
  assert.equal(googleDayCap(0, 30), GOOGLE_DAILY_CALLS);
  assert.equal(googleDayCap(5_000, 20), GOOGLE_DAILY_CALLS, 'a busy start: still the whole day');
  assert.equal(googleDayCap(6_000, 10), 250, '2,500 left over 10 days');
  assert.equal(googleDayCap(8_400, 1), 100);
  assert.equal(googleDayCap(8_500, 3), 0);
  const kv = memKv();
  for (let d = 1; d <= 20; d++) kv.store.set(`weather:google:2026-10-${String(d).padStart(2, '0')}`, '300');
  const noon = Date.parse('2026-10-21T04:00:00Z'); // noon in Taipei on the 21st
  assert.deepEqual(await googleToday({ RATE_LIMIT_KV: kv }, noon), { before: 6_000, daysLeft: 11, cap: 227 });
  kv.store.set('weather:google:2026-10-21', '226');
  assert.equal(await googleAllowed({ RATE_LIMIT_KV: kv }, noon, 1), true);
  assert.equal(await googleAllowed({ RATE_LIMIT_KV: kv }, noon, 1), false, "the day's share of what's left is spent");
});

test('the township list for the picker', async () => {
  const res = await handleWeather(new Request('https://w.example/weather/places'), env, {}, '/weather/places');
  const list = await res.json();
  // Every one of Taiwan's 368 townships, a station in it or not (臺中市西區 and 臺南市東區 were missing, 2026-11-12).
  assert.equal(list.length, 368);
  assert.equal(new Set(list.map(([c, t]) => c + t)).size, 368);
  for (const [c, t] of [['臺中市', '西區'], ['臺中市', '中區'], ['臺南市', '東區'], ['高雄市', '鳥松區'], ['基隆市', '信義區']]) assert.ok(list.some(x => x[0] === c && x[1] === t), c + t);
  const xinyi = list.find(([c, t]) => c === '臺北市' && t === '信義區');
  assert.ok(xinyi && Math.abs(xinyi[2] - 25.03) < 0.05);
  assert.equal(list[0][0], '宜蘭縣');
  // Each where its people are, not the middle of its stations (2026-11-20: 旗津區
  // sat in the South China Sea with 東沙島 and 南沙島's, 加入 refused it; 基隆市中正區
  // 22 km out with 彭佳嶼's): within 12 km of a station of its own, in Taiwan's box.
  for (const [c, t, la, lo] of list) {
    assert.ok(la > 21.8 && la < 26.5 && lo > 118 && lo < 122.1, `${c}${t} at ${la},${lo}`);
    const own = STATIONS.filter(s => s[4] === c && s[5] === t);
    if (own.length) assert.ok(Math.min(...own.map(s => km(la, lo, s[2], s[3]))) < 12, `${c}${t} is far from its own stations`);
  }
  const qijin = list.find(([c, t]) => c === '高雄市' && t === '旗津區');
  assert.ok(km(qijin[2], qijin[3], 22.6146, 120.2647) < 3, '旗津區 is at 旗津');
});

test('Google is asked at most GOOGLE_DAILY_CALLS times a day; far hours every 6 hours; then CWA alone', async () => {
  const kv = memKv();
  kv.store.set('weather:google:2026-10-02', String(GOOGLE_DAILY_CALLS));
  const log = [];
  const { resp, sources } = await buildCell({ ...env, RATE_LIMIT_KV: kv }, 25.034, 121.565, { fetchFn: upstream(log), now: NOW });
  assert.equal(sources.google, 'capped');
  assert.ok(!log.some(p => p.startsWith('/v1/')));
  assert.ok(resp.hours.length > 0 && resp.days.length > 0);
  const kv2 = memKv();
  const first = await buildCell({ ...env, RATE_LIMIT_KV: kv2 }, 25.034, 121.565, { fetchFn: upstream(), now: NOW });
  assert.equal(kv2.store.get('weather:google:2026-10-02'), '13');
  const log2 = [];
  const soon = await buildCell({ ...env, RATE_LIMIT_KV: kv2 }, 25.034, 121.565, { fetchFn: upstream(log2), now: NOW + 3_600_000, prev: first });
  assert.equal(log2.filter(p => p.startsWith('/v1/')).length, 4, 'an hour later: near only');
  assert.equal(soon.resp.hours.length, 240, 'the far hours carried over');
  const log3 = [];
  await buildCell({ ...env, RATE_LIMIT_KV: kv2 }, 25.034, 121.565, { fetchFn: upstream(log3), now: NOW + 7 * 3_600_000, prev: soon });
  assert.equal(log3.filter(p => p.startsWith('/v1/')).length, 12, 'after 6 hours: the far ones again');
  // Room for 4 but not 12: near only.
  kv2.store.set('weather:google:2026-10-03', String(GOOGLE_DAILY_CALLS - 5)); // +14 h is the next Taipei day
  const log4 = [];
  await buildCell({ ...env, RATE_LIMIT_KV: kv2 }, 25.034, 121.565, { fetchFn: upstream(log4), now: NOW + 14 * 3_600_000, prev: soon });
  assert.equal(log4.filter(p => p.startsWith('/v1/')).length, 4);
});

test('between Google\'s 30-minute forecast refreshes, only its current conditions are asked again', async () => {
  const kv = memKv();
  const first = await buildCell({ ...env, RATE_LIMIT_KV: kv }, 25.034, 121.565, { fetchFn: upstream(), now: NOW });
  const log = [];
  const quarter = await buildCell({ ...env, RATE_LIMIT_KV: kv }, 25.034, 121.565, { fetchFn: upstream(log), now: NOW + 16 * 60_000, prev: first });
  assert.deepEqual(log.filter(p => p.startsWith('/v1/')).map(p => p.split('/').pop()), ['currentConditions:lookup'], '1 call, not 4');
  assert.equal(kv.store.get('weather:google:2026-10-02'), '14');
  assert.equal(quarter.sources.google, 'ok');
  assert.equal(quarter.resp.hours.length, 240, 'the forecast kept');
  assert.equal(quarter.parts.google.fcAt, NOW, 'the forecast\'s own time kept');
  assert.equal(quarter.parts.google.at, NOW + 16 * 60_000);
  const log2 = [];
  await buildCell({ ...env, RATE_LIMIT_KV: kv }, 25.034, 121.565, { fetchFn: upstream(log2), now: NOW + 31 * 60_000, prev: quarter });
  assert.equal(log2.filter(p => p.startsWith('/v1/')).length, 4, 'past 30 minutes: the forecast again');
});

test('status says which keys are set and answer, never the keys', async () => {
  const fetchFn = async url => (url.includes('googleapis') ? answer(200, { temperature: { degrees: 28 } }) : answer(401, `bad key CWA-SECRET-0000 in ${url}`));
  const r = await weatherStatus({ ...env, MOENV_KEY: '' }, fetchFn);
  assert.equal(r.sources.google.ok, true);
  assert.equal(r.sources.cwa.ok, false);
  assert.equal(r.sources.cwa.status, 401);
  assert.deepEqual(r.sources.moenv, { key: false, ok: false, note: 'not set' });
  assert.ok(!JSON.stringify(r).includes('CWA-SECRET-0000'));
  assert.equal(scrub('a g-secret-key-123 b', env), 'a *** b');
});

test('samples are a fixed list, cached in KV', async () => {
  const kv = memKv();
  let calls = 0;
  const fetchFn = async () => (calls++, answer(200, { ok: 1, echo: 'g-secret-key-123' }));
  const req = q => new Request('https://w.example/weather/status' + q);
  const bad = await handleWeather(req('?sample=../x'), { ...env, RATE_LIMIT_KV: kv }, {}, '/weather/status', { fetchFn });
  assert.equal(bad.status, 404);
  for (let i = 0; i < 2; i++) {
    const j = await (await handleWeather(req('?sample=google-current'), { ...env, RATE_LIMIT_KV: kv }, {}, '/weather/status', { fetchFn })).json();
    assert.equal(j.status, 200);
    assert.ok(!j.body.includes('g-secret-key-123'));
  }
  assert.equal(calls, 1);
  assert.equal(await kv.get(`weather:google:${twDay(Date.now())}`), '1', 'a Google sample counts under the cap');
});

test('a Google sample past the daily cap asks nobody', async () => {
  const kv = memKv();
  await kv.put(`weather:google:${twDay(Date.now())}`, String(GOOGLE_DAILY_CALLS));
  let calls = 0;
  const fetchFn = async () => (calls++, answer(200, { ok: 1 }));
  const r = await handleWeather(new Request('https://w.example/weather/status?sample=google-days'), { ...env, RATE_LIMIT_KV: kv }, {}, '/weather/status', { fetchFn });
  assert.equal((await r.json()).status, 429);
  assert.equal(calls, 0);
});

test('default weights start Google 0.6, CWA 0.4', () => {
  assert.deepEqual(DEFAULT_WEIGHTS.pop, { google: 0.6, cwa: 0.4 });
});

test('one sentence and the morning brief, from the numbers', async () => {
  const { resp } = await buildCell({ ...env, RATE_LIMIT_KV: memKv() }, 25.034, 121.565, { fetchFn: upstream(), now: NOW });
  assert.match(resp.headline, /^現在陰，/);
  assert.match(resp.headline, /明天最高 \d+°、最低 \d+°。$/, 'evening: tomorrow');
  const morning = NOW + 11 * 3_600_000; // 06:46 the next day
  const b = briefText(resp, morning);
  // The title the app's own name only (one line on a phone: the low was cut off, 11-25); the day's sky and range lead
  // the line under it, then plain sentences with what to do (Jay 12-03, "text messy"): nothing routine.
  assert.equal(b.title, '{title}');
  assert.equal(b.body, '小雨，24–28°。\n13 點前後 40% 會下雨，帶摺疊傘。\n穿輕薄短袖。');
  assert.ok(!/UV|空氣良好|點中/.test(b.body), b.body);
  const bad = { ...resp, advice: [...resp.advice.map(a => (a.kind === 'sun' ? { ...a, level: '過量', why: { ...a.why, uv: 9 } } : a)), { kind: 'mask', level: 'bad', why: { aqi: 132 } }] };
  // Two warnings too long for one line: the first, so the 4 lines a lock screen shows hold the day, the rain, it and what to wear.
  assert.equal(briefText(bad, morning).body.split('\n')[2], '空氣不佳（AQI 132），出門戴口罩。');
  assert.match(briefText(bad, morning).body, /\n穿輕薄短袖。$/);
  assert.equal(b.place, '信義區');
  for (const w of ['Google', 'google', 'CWA', '氣象署']) assert.ok(!b.body.includes(w) && !resp.headline.includes(w));
  const t = h => Date.parse('2026-10-03T00:00:00+08:00') + h * 3_600_000;
  assert.equal(rainPhrase([{ t: t(8), pop: 10 }, { t: t(15), pop: 70 }], t(8)), '15 點起可能下雨（70%）');
  assert.equal(rainPhrase([{ t: t(8), pop: 10 }, { t: t(10), pop: 35 }], t(8)), '10 點前後 35% 會下雨');
  assert.equal(rainPhrase([{ t: t(8), pop: 10 }], t(8)), '未來 12 小時不太會下雨');
  assert.equal(rainPhrase([{ t: t(8), pop: 80 }], t(8) + 600_000), '正在或即將下雨（80%）');
  // An English subscriber's brief is in English, the place's name too (it was 信義區, 11-18).
  const en = briefText(resp, morning, 'en');
  assert.equal(en.title, '{title}');
  assert.equal(en.body, '24–28°.\nSmall umbrella: 40% around 13:00.\nLight short sleeves.');
  assert.equal(en.place, 'Xinyi');
  assert.ok(en.body && !/[\u4e00-\u9fff]/.test(en.body), en.body);
  assert.equal(rainPhrase([{ t: t(8), pop: 10 }, { t: t(15), pop: 70 }], t(8), 12, undefined, 'en'), 'Rain likely from 15:00 (70%)');
});

test('the morning brief about 我的行程: the way, the range where you\'ll be, the rain with where (Jay 12-14)', async () => {
  const t = h => Date.parse('2026-12-15T00:00:00+08:00') + h * 3_600_000;
  const day = (temp, pop) => ({ tz: 'Asia/Taipei', hours: Array.from({ length: 18 }, (_, i) => ({ t: t(6 + i), temp: temp(6 + i), feels: temp(6 + i), pop: pop(6 + i), uv: 0 })), days: [] });
  // 家 cool and dry; 學校 warmer, wet from 15:00 (while you're there), dry again by 17:00 (when you've gone home).
  const home = day(h => 16 + (h > 12 ? 1 : 0), () => 10);
  const school = day(h => 19 + (h > 10 ? 4 : 0), h => (h >= 15 && h < 17 ? 70 : h >= 17 ? 90 : 10));
  const stops = [{ name: '家', from: t(6), to: t(7) }, { name: '學校', from: t(7), to: t(17) }, { name: '家', from: t(17), to: t(22) }];
  const b = routeBrief(stops, [home, school, home], t(6) + 30 * 60_000);
  assert.equal(b.title, '{title}');
  assert.equal(b.place, '', 'no {place}: the title is 我的行程\'s');
  assert.equal(b.body, '家 → 學校 → 家，16–23°。\n學校 15 點起 70% 會下雨，帶傘。\n帶件薄外套。');
  // 學校's 90% after 17:00 is never said: you're home by then.
  assert.ok(!/90%/.test(b.body), b.body);
  const dry = routeBrief(stops, [home, day(() => 22, () => 5), home], t(6) + 30 * 60_000, 'en');
  assert.equal(dry.body, '家 → 學校 → 家, 16–22°.\nLittle chance of rain anywhere.\nLong or short sleeves.');
  // Through the check push.js makes: each place read once, the route said.
  const e = { ...env, RATE_LIMIT_KV: memKv() };
  const morning = NOW + 11 * 3_600_000;
  const from = Math.floor(morning / 3_600_000) * 3_600_000;
  const w = { lat: 25.034, lon: 121.565, kind: 'brief', stops: [{ lat: 25.034, lon: 121.565, name: '家', from, to: from + 3_600_000 }, { lat: 24.8386, lon: 121.0177, name: '學校', from: from + 3_600_000, to: from + 11 * 3_600_000 }, { lat: 25.034, lon: 121.565, name: '家', from: from + 11 * 3_600_000, to: from + 16 * 3_600_000 }] };
  const got = await weatherCheck(e, w, { fetchFn: upstream(), now: morning });
  assert.match(got.body, /^家 → 學校 → 家，\d+–\d+°。/);
  // A single place stays the place's own brief.
  assert.match((await weatherCheck(e, { ...w, stops: w.stops.slice(0, 1) }, { fetchFn: upstream(), now: morning })).body, /^小雨，/);
});

test('the morning brief fits a lock screen: one thing a line, each one line, at most 4 (Jay 12-14)', () => {
  const t = h => Date.parse('2026-12-15T00:00:00+08:00') + h * 3_600_000;
  const day = (temp, pop, extra = {}) => ({ tz: 'Asia/Taipei', hours: Array.from({ length: 18 }, (_, i) => ({ t: t(6 + i), temp: temp(6 + i), feels: temp(6 + i), pop: pop(6 + i), uv: 0, ...extra })), days: [] });
  // The worst day: rain, thunder, bad air, heat, strong sun, wind, layers.
  const worst = { tz: 'Asia/Taipei', hours: [], days: [{ date: '2026-12-15', hi: 35, lo: 26, day: { condition: { text: '午後雷陣雨' } } }],
    advice: [{ kind: 'thunder', level: 'yes', why: { from: t(13) } }, { kind: 'mask', level: 'bad', why: { aqi: 168 } }, { kind: 'heat', level: 'hot', why: { feels: 39 } }, { kind: 'sun', level: '危險', why: { from: t(10), to: t(15), uv: 12 } }, { kind: 'wind', level: 'yes', why: { gust: 88 } }, { kind: 'wear', level: 'sleeves', why: { layers: true } }] };
  worst.hours = day(() => 30, h => (h >= 14 ? 100 : 20)).hours;
  const names = [['家', '學校', '家'], ['家', '學校', '補習班', '家'], ['宿舍', '台大醫院', '健身房', '宿舍'], ['新竹市立光華國民中學', '家']];
  const all = [];
  for (const lang of ['zh', 'en']) {
    all.push(briefText(worst, t(6) + 1800_000, lang).body, briefText(worst, t(15), lang).body, briefText({ ...worst, advice: [] }, t(6), lang).body);
    for (const n of names) {
      const stops = n.map((name, i) => ({ name, from: t(6 + i * 4), to: t(10 + i * 4) }));
      all.push(routeBrief(stops, n.map(() => worst), t(6) + 1800_000, lang).body, routeBrief(stops, n.map(() => day(() => 18, () => 45)), t(6), lang).body);
    }
  }
  for (const body of all) {
    const lines = body.split('\n');
    assert.ok(lines.length <= NOTICE_LINES, body);
    // Each line one line, but a place's own long name (Jay's to pick): then the lines still add up to 4.
    assert.ok(lines.reduce((n, x) => n + Math.ceil(noticeWidth(x) / NOTICE_LINE), 0) <= NOTICE_LINES, body);
    if (!body.includes('新竹市立')) for (const x of lines) assert.ok(noticeWidth(x) <= NOTICE_LINE, `${x} (${noticeWidth(x).toFixed(1)})`);
  }
  // The day and the rain always stay.
  assert.match(all[0], /^午後雷陣雨，26–35°。\n14 點起 100% 會下雨，帶傘。\n/);
});

test('the rain alert answers only when the next 2 hours turn wet', async () => {
  const kv = memKv();
  const e = { ...env, RATE_LIMIT_KV: kv };
  // Tomorrow 13:00 is 41% blended in the fixtures: 12:30 → no alert.
  const at = Date.parse('2026-10-03T12:30:00+08:00');
  await cellForecast(e, null, 25.034, 121.565, { fetchFn: upstream(), now: at - 10 * 60_000 });
  assert.equal(await weatherCheck(e, { lat: 25.034, lon: 121.565, kind: 'rain' }, { fetchFn: upstream(), now: at }), null);
  // The same with a wet hour.
  const entry = JSON.parse(kv.store.get('weather:cell:25.03,121.57'));
  entry.resp.hours.find(h => h.t === Date.parse('2026-10-03T13:00:00+08:00')).pop = 75;
  kv.store.set('weather:cell:25.03,121.57', JSON.stringify(entry));
  const alert = await weatherCheck(e, { lat: 25.034, lon: 121.565, kind: 'rain' }, { fetchFn: upstream(), now: at });
  assert.equal(alert.title, '{title}');
  assert.equal(alert.body, '13:00 降雨機率 75%，記得帶傘');
  assert.equal(alert.place, '信義區');
  const alertEn = await weatherCheck(e, { lat: 25.034, lon: 121.565, kind: 'rain' }, { fetchFn: upstream(), now: at, lang: 'en' });
  assert.equal(alertEn.body, '75% chance of rain at 13:00; take an umbrella');
  // The notice as the phone shows it (push.js fills the app's own title, Weather's pins.mjs): no Chinese, one space.
  assert.equal(alertEn.place, 'Xinyi');
  assert.equal(alertEn.title.replace('{title}', placedTitle('Rain soon in {place}', alertEn.place)), 'Rain soon in Xinyi');
  assert.equal(alert.title.replace('{title}', placedTitle('{place}快下雨了', alert.place)), '信義區 快下雨了');
  // A fresh radar frame with nothing coming for two hours: the wet hour within the hour waits (Jay 2026-11-10).
  const still = btoa(String.fromCharCode(...new Uint8Array(2 * 14 * 18)));
  const DATA = { get: async (k, o) => ({ customMetadata: { at: String(at - 10 * 60_000), motion: still }, arrayBuffer: async () => new ArrayBuffer(o.range.length) }) };
  assert.equal(await weatherCheck({ ...e, DATA }, { lat: 25.034, lon: 121.565, kind: 'rain' }, { fetchFn: upstream(), now: at }), null);
  const brief = await weatherCheck(e, { lat: 25.034, lon: 121.565, kind: 'brief' }, { fetchFn: upstream(), now: at });
  assert.match(brief.body, /^小雨，\d+–\d+°。/);
});

test('opened cells are noted for the scoring, at most every 6 hours', async () => {
  const kv = memKv();
  const e = { ...env, RATE_LIMIT_KV: kv };
  let writes = 0;
  const put = kv.put;
  kv.put = async (k, v) => (k === 'weather:recent' && writes++, put(k, v));
  await noteRecent(e, '25.03,121.57', NOW);
  await noteRecent(e, '25.03,121.57', NOW + 3_600_000);
  await noteRecent(e, '24.15,120.68', NOW + 3_600_000);
  assert.equal(writes, 2);
  assert.deepEqual(Object.keys(JSON.parse(kv.store.get('weather:recent'))).sort(), ['24.15,120.68', '25.03,121.57']);
});

test('the place to the township (NLSC), cached; no 村里', async () => {
  const xml = '<townVillageItem><ctyCode>63000</ctyCode><ctyName>臺北市</ctyName><townCode>63000020</townCode><townName>信義區</townName><villageCode>63000020001</villageCode><villageName>西村里</villageName></townVillageItem>';
  assert.deepEqual(parseVillage(xml), { county: '臺北市', town: '信義區' });
  assert.deepEqual(parseVillage('<error/>'), { county: null, town: null });
  const store = new Map();
  const cache = { match: async k => (store.has(k) ? new Response(store.get(k)) : undefined), put: async (k, r) => void store.set(k, await r.text()) };
  const urls = [];
  const fetchFn = async url => (urls.push(url), { ok: true, text: async () => xml });
  assert.deepEqual(await whereIs(25.03412, 121.56456, { fetchFn, cache }), { county: '臺北市', town: '信義區' });
  await whereIs(25.0339, 121.5649, { fetchFn, cache });
  assert.deepEqual(urls, ['https://api.nlsc.gov.tw/other/TownVillagePointQuery1/121.565/25.034'], 'the same ~100 m: cached');
  const e = { ...env, RATE_LIMIT_KV: memKv() };
  const res = await handleWeather(new Request('https://w.example/weather/where?lat=25.034&lon=121.565'), e, {}, '/weather/where', { session: { s: 'x' }, fetchFn, cache });
  assert.equal((await res.json()).village, undefined);
  assert.equal((await handleWeather(new Request('https://w.example/weather/where?lat=25&lon=121'), e, {}, '/weather/where', { fetchFn, cache })).status, 401);
});

test('AQI: each site\'s last 48 hours, and the nearest one\'s in the answer', async () => {
  const sites = fx('moenv-aqi');
  const at = Date.parse('2026-10-02T19:00:00+08:00');
  let hist = addAirReading(null, sites, at);
  assert.deepEqual(hist.sites['松山'][0].slice(0, 1), [at]);
  hist = addAirReading(hist, sites, at);
  assert.equal(hist.sites['松山'].length, 1, 'the same reading once');
  hist = addAirReading(hist, sites.map(s => ({ ...s, publishtime: '2026/10/02 20:00:00', aqi: '50' })), at + 3_600_000);
  assert.equal(hist.sites['松山'].length, 2);
  assert.equal(addAirReading(hist, [], at + 50 * 3_600_000).sites['松山'], undefined, 'older than 48 hours dropped');
  const kv = memKv();
  kv.store.set('weather:aqi:hist', JSON.stringify(hist));
  const { resp } = await buildCell({ ...env, RATE_LIMIT_KV: kv }, 25.034, 121.565, { fetchFn: upstream(), now: NOW + 3_600_000 });
  // The cron's readings (the owner wants no more history than that).
  assert.equal(resp.air.history.length, 2);
  assert.deepEqual(Object.keys(resp.air.history[0]), ['t', 'aqi', 'pm25']);
});

test('air: Google hours pulled toward the station, days blended with MOENV, Google alone past it', () => {
  const now = Date.parse('2026-10-02T12:00:00Z'); // 20:00 Taipei
  const g = Array.from({ length: 60 }, (_, i) => ({ t: now + i * 3_600_000, aqi: 50, pm25: 12 }));
  const air = { aqi: 30, at: now - 3_600_000, forecast: { days: [{ date: '2026-10-02', aqi: 40, main: 'x' }, { date: '2026-10-03', aqi: 70, main: 'y' }] } };
  const fc = airForecast(air, g, now);
  assert.equal(fc.hours.length, 60);
  assert.ok(fc.hours[0].aqi < 40, 'starts near the station (30), not Google (50)');
  assert.ok(fc.hours[59].aqi >= 48, 'fades back to Google');
  const day = Object.fromEntries(fc.days.map(d => [d.date, d.aqi]));
  assert.equal(day['2026-10-02'], 40, 'a 4-hour evening: MOENV alone');
  assert.ok(day['2026-10-03'] > 50 && day['2026-10-03'] < 70, 'both: blended');
  assert.equal(day['2026-10-04'], 50, 'Google alone');
  // No Google: MOENV's days as they are.
  assert.deepEqual(airForecast(air, null, now).days.map(d => d.aqi), [40, 70]);
});

test('Google air hours: Taiwan AQI only', () => {
  const j = { hourlyForecasts: [{ dateTime: '2026-10-02T12:00:00Z', indexes: [{ code: 'uaqi', aqi: 70 }, { code: 'twn_epa', aqi: 41 }], pollutants: [{ code: 'pm25', concentration: { value: 9.84 } }] }, { dateTime: '2026-10-02T13:00:00Z', indexes: [{ code: 'uaqi', aqi: 70 }] }] };
  assert.deepEqual(parseGoogleAir(j), [{ t: Date.parse('2026-10-02T12:00:00Z'), aqi: 41, pm25: 9.8 }]);
  const b = googleAirBody(25, 121, Date.parse('2026-10-02T11:46:00Z'));
  assert.equal(b.period.startTime, '2026-10-02T12:00:00.000Z');
  assert.deepEqual(b.customLocalAqis, [{ regionCode: 'tw', aqi: 'twn_epa' }]);
});

test('advice for the week: each kind with a sentence and a mark a day', () => {
  const at = Date.parse('2026-10-03T07:00:00+08:00');
  const hours = Array.from({ length: 24 }, (_, h) => ({ t: Date.parse(`2026-10-03T${String(h).padStart(2, '0')}:00:00+08:00`), temp: 26, feels: 27, uv: 0, pop: 10 }));
  const day = (date, o) => ({ date, hi: 30, lo: 24, feelsHi: 31, feelsLo: 25, pop: 10, uvMax: 5, day: { condition: { code: 'CLOUDY' } }, ...o });
  const days = [
    day('2026-10-03'),
    day('2026-10-04', { pop: 60 }),
    day('2026-10-05', { pop: 35, uvMax: 9 }),
    day('2026-10-06', { hi: 22, lo: 16, feelsHi: 21, feelsLo: 14 }),
    day('2026-10-07', { feelsHi: 36 }),
    day('2026-10-08'),
    day('2026-10-09'),
    day('2026-10-10')
  ];
  const air = { aqi: 40, forecast: { days: [{ date: '2026-10-03', aqi: 45 }, { date: '2026-10-04', aqi: 120 }] } };
  const k = Object.fromEntries(advise({ hours, days, air }, at).map(a => [a.kind, a]));
  assert.equal(k.umbrella.week.text, '週日要帶傘；週一可能有雨');
  assert.equal(k.umbrella.level, 'none', 'nothing today, the week still says');
  assert.equal(k.umbrella.week.days.length, 7);
  assert.deepEqual(k.umbrella.week.days.slice(0, 3).map(d => d.mark), [null, 'yes', 'maybe']);
  assert.match(k.sun.week.text, /週一最強（UV 9 過量）/);
  assert.match(k.wear.week.text, /週二起轉涼，薄外套/);
  assert.equal(k.heat.week.text, '週三體感超過 34°，多喝水');
  assert.equal(k.mask.week.text, '週日空氣差，戴口罩');
  assert.ok(k.week.week.days.some(d => d.mark === 'good'));
});

test('far hours: a failing page is tried again, a partial set kept and asked again in 30 minutes', async () => {
  const kv = memKv();
  const first = await buildCell({ ...env, RATE_LIMIT_KV: kv }, 25.034, 121.565, { fetchFn: upstream([], { failPages: [6] }), now: NOW });
  assert.equal(first.parts.far.partial, true);
  assert.match(first.parts.far.error, /page 6/);
  assert.equal(first.resp.hours.length, 120, '5 pages of 24');
  const log = [];
  const later = await buildCell({ ...env, RATE_LIMIT_KV: kv }, 25.034, 121.565, { fetchFn: upstream(log), now: NOW + 31 * 60_000, prev: first });
  assert.ok(log.some(p => p.endsWith('#p10')), 'asked again after 30 minutes');
  assert.equal(later.resp.hours.length, 240);
  assert.ok(!later.parts.far.partial);
  // A failing page once: the retry gets it.
  let n = 0;
  const flaky = upstream();
  const once = async (url, init) => (url.includes('pageToken=p4') && !n++ ? { ok: false, status: 503, text: async () => 'x' } : flaky(url, init));
  const ok = await buildCell({ ...env, RATE_LIMIT_KV: memKv() }, 25.034, 121.565, { fetchFn: once, now: NOW });
  assert.equal(ok.resp.hours.length, 240);
});

test('advice for daily life: commute, the best hours outside, laundry, the window, sleep, the car', () => {
  const at = Date.parse('2026-10-03T06:30:00+08:00');
  const hour = (d, h, o) => ({ t: Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00+08:00`), temp: 24, feels: 24, uv: 2, pop: 10, humidity: 70, ...o });
  const hours = [...Array.from({ length: 24 }, (_, h) => hour('2026-10-03', h)), ...Array.from({ length: 24 }, (_, h) => hour('2026-10-04', h, { feels: 29 }))];
  hours[18] = hour('2026-10-03', 18, { pop: 65 });
  for (const h of [10, 11, 12, 13, 14]) hours[h] = hour('2026-10-03', h, { feels: 33, uv: 9 });
  const day = (date, o) => ({ date, hi: 28, lo: 23, pop: 10, uvMax: 5, day: { condition: { code: 'PARTLY_CLOUDY' } }, ...o });
  const days = [day('2026-10-03', { pop: 65 }), day('2026-10-04'), day('2026-10-05'), day('2026-10-06'), day('2026-10-07')];
  const k = Object.fromEntries(advise({ hours, days, air: { aqi: 30, level: '良好' } }, at).map(a => [a.kind, a]));
  assert.equal(k.commute.text, '通勤：早上乾爽，傍晚 65%');
  assert.equal(k.commute.level, 'yes');
  assert.match(k.run.text, /^跑步：今天 (5|6|7|8|15|16|17|18)–\d+時 24°$/);
  assert.ok(!/今天 1[0-4]–/.test(k.run.text), 'not in the hot hours');
  assert.equal(k.run.week.days[0].v.endsWith('時'), true);
  assert.equal(k.laundry.text, '曬衣：明天 9–16時');
  assert.equal(k.weekend.text, '週末：週日較好，28°');
  assert.equal(k.laundry.week.days[0].mark, 'bad');
  assert.equal(k.window.text, '開窗：空氣好，可通風');
  assert.equal(k.sleep.text, '睡覺：今晚 28°，開冷氣', 'tonight: 23–5 時, into the 4th');
  assert.equal(k.carwash.text, '洗車：3 天不下雨');
  // Bad air: close the window; rain ahead: no car wash.
  const k2 = Object.fromEntries(advise({ hours, days: days.map(d => ({ ...d, pop: 60 })), air: { aqi: 130, level: '對敏感族群不健康' } }, at).map(a => [a.kind, a]));
  assert.equal(k2.window.text, '開窗：空氣差，關窗');
  assert.ok(!k2.carwash);
  assert.equal(k2.laundry.text, '曬衣：這週用烘乾');
});

test('advice: damp, a drop in the lows, strong wind, thunder, fog', () => {
  const at = Date.parse('2026-10-03T06:30:00+08:00');
  const hour = (h, o) => ({ t: Date.parse(`2026-10-03T${String(h).padStart(2, '0')}:00:00+08:00`), temp: 24, feels: 24, uv: 2, pop: 10, humidity: 92, wind: { gust: 20 }, thunder: 10, vis: 10, ...o });
  const hours = Array.from({ length: 24 }, (_, h) => hour(h));
  hours[15] = hour(15, { thunder: 60, wind: { gust: 62 } });
  hours[16] = hour(16, { thunder: 50 });
  hours[7] = hour(7, { vis: 0.8 });
  const days = [{ date: '2026-10-03', hi: 28, lo: 22, pop: 10 }, { date: '2026-10-04', hi: 22, lo: 16, pop: 10 }];
  const k = Object.fromEntries(advise({ hours, days, air: null }, at).map(a => [a.kind, a]));
  assert.equal(k.humid.text, '除濕：濕度 92%，衣物易潮');
  assert.equal(k.temp.text, '降溫：明早 16°，低 6°');
  assert.equal(k.wind.text, '強風：15時陣風 62 km/h');
  assert.equal(k.thunder.text, '雷雨：15–17時可能打雷');
  assert.equal(k.fog.text, '起霧：7時能見度 0.8 公里');
});

test("a rain chance in steps of 10: Google's 5% and CWA's 0% read 0%, not 3%", () => {
  assert.deepEqual([0, 3, 4, 5, 14, 15, 28, 96, 100].map(popStep), [0, 0, 0, 10, 10, 20, 30, 100, 100]);
  assert.equal(popStep(null), null);
  assert.equal(popStep(undefined), null);
});

test("kept answers go to Cloudflare's cache, and to KV at most hourly", async () => {
  const store = new Map();
  globalThis.caches = { default: { match: async k => (store.has(k) ? new Response(store.get(k)) : undefined), put: async (k, r) => void store.set(k, await r.text()) } };
  try {
    const kv = memKv();
    const e = { ...env, RATE_LIMIT_KV: kv };
    const first = await keepJson(e, 'weather:cell:x', { at: NOW, v: 1 }, 3600, null);
    assert.equal(first.kvAt, NOW);
    assert.equal(JSON.parse(kv.store.get('weather:cell:x')).v, 1);
    const second = await keepJson(e, 'weather:cell:x', { at: NOW + 15 * 60_000, v: 2 }, 3600, first);
    assert.equal(JSON.parse(kv.store.get('weather:cell:x')).v, 1, 'KV not written again within the hour');
    assert.equal((await keptJson(e, 'weather:cell:x')).v, 2, 'the cache has the new one');
    await keepJson(e, 'weather:cell:x', { at: NOW + KV_EVERY_MS, v: 3 }, 3600, second);
    assert.equal(JSON.parse(kv.store.get('weather:cell:x')).v, 3, 'an hour on: KV again');
    store.clear();
    assert.equal((await keptJson(e, 'weather:cell:x')).v, 3, 'an emptied cache falls back to KV');
  } finally {
    delete globalThis.caches;
  }
});

test("Weather's dev door: a page on this computer without a pass, as Transit's; nothing else, and closed by WEATHER_DEV", async () => {
  const worker = (await import('../worker.js')).default;
  const ctx = { waitUntil: () => {} };
  const ask = (origin, e = {}) => worker.fetch(new Request('https://orbit-workers-proxy.test/weather?lat=x&lon=121', { headers: { Origin: origin, 'CF-Connecting-IP': '203.0.113.7' } }), e, ctx);
  assert.equal((await ask('http://localhost:8123')).status, 400, 'let in: the place is checked next');
  assert.equal((await ask('https://orbit.jaypengx.com')).status, 401);
  assert.equal((await ask('https://localhost.evil.com')).status, 401);
  assert.equal((await ask('http://localhost:8123', { WEATHER_DEV: 'off' })).status, 401);
});

test('today\'s earlier hours are kept from the last answer, for the day sheet (Jay 2026-11-01)', () => {
  const H = 3_600_000;
  const at = Date.parse('2026-11-01T21:10:00+08:00');
  const hour = s => ({ t: Date.parse(`${s}+08:00`), temp: 24 });
  const old = { past: [hour('2026-11-01T06:00:00'), hour('2026-10-31T23:00:00')], hours: [hour('2026-11-01T18:00:00'), hour('2026-11-01T19:00:00'), hour('2026-11-01T20:00:00'), hour('2026-11-01T21:00:00')] };
  const resp = { tz: 'Asia/Taipei', hours: [hour('2026-11-01T21:00:00'), hour('2026-11-01T22:00:00')] };
  const past = keepPast(old, resp, at);
  assert.deepEqual(past.map(h => h.t), [6, 18, 19, 20].map(n => Date.parse(`2026-11-01T${String(n).padStart(2, '0')}:00:00+08:00`)), 'today\'s only, before the first hour, oldest first');
  assert.deepEqual(keepPast(null, resp, at), []);
  assert.equal(keepPast(old, resp, at + 3 * H).length, 0, 'gone the next day');
});

// Outside Taiwan (2026-11-06): NLSC has no name, so OpenStreetMap's city and
// country, in the page's language, each kept; Taiwan never asks it.
test('the place abroad: OpenStreetMap city and country, by language, cached', async () => {
  const store = new Map();
  const cache = { match: async k => (store.has(k) ? new Response(store.get(k)) : undefined), put: async (k, r) => void store.set(k, await r.text()) };
  const urls = [];
  const fetchFn = async url => {
    urls.push(url);
    if (url.includes('nlsc')) return { ok: true, text: async () => '<error/>' };
    const en = url.includes('accept-language=en');
    return { ok: true, json: async () => ({ address: { city: en ? 'Los Angeles' : '洛杉磯', state: 'California', country: en ? 'United States' : '美國' } }) };
  };
  assert.deepEqual(await whereIs(34.05, -118.25, { fetchFn, cache, lang: 'en' }), { county: 'United States', town: 'Los Angeles', abroad: true });
  assert.deepEqual(await whereIs(34.05, -118.25, { fetchFn, cache }), { county: '美國', town: '洛杉磯', abroad: true });
  await whereIs(34.05, -118.25, { fetchFn, cache, lang: 'en' });
  assert.equal(urls.filter(u => u.includes('nominatim')).length, 2, 'each language asked once');
  assert.equal(urls.filter(u => u.includes('nlsc')).length, 1, "NLSC's empty answer kept too");
});

// MOENV's AQI forecast (AQF_P_01) changes on 2026-11-10: a timeperiod field
// (全日, 上午, 下午), 4 days not 3, and the first day in three rows. Both
// shapes read the same, and the first day is its 全日 row, never counted again.
const aqfRow = (publishtime, forecastdate, aqi, extra = {}) => ({ area: '北部', publishtime, forecastdate, aqi: String(aqi), majorpollutant: '細懸浮微粒', ...extra });
const aqfOld = [
  aqfRow('2026-11-09 10:30', '2026-11-09', 45),
  aqfRow('2026-11-09 10:30', '2026-11-10', 60, { majorpollutant: '臭氧八小時' }),
  aqfRow('2026-11-09 10:30', '2026-11-11', 70),
  { ...aqfRow('2026-11-09 10:30', '2026-11-09', 120), area: '中部' }
];
const aqfNew = [
  aqfRow('2026-11-10 10:30', '2026-11-10', 85, { timeperiod: '全日', majorpollutant: '臭氧八小時' }),
  aqfRow('2026-11-10 10:30', '2026-11-10', 40, { timeperiod: '上午' }),
  aqfRow('2026-11-10 10:30', '2026-11-10', 85, { timeperiod: '下午', majorpollutant: '臭氧八小時' }),
  aqfRow('2026-11-10 10:30', '2026-11-11', 55, { timeperiod: '全日' }),
  aqfRow('2026-11-10 10:30', '2026-11-12', 50, { timeperiod: '全日' }),
  aqfRow('2026-11-10 10:30', '2026-11-13', 65, { timeperiod: '全日' }),
  { ...aqfRow('2026-11-10 10:30', '2026-11-10', 130, { timeperiod: '全日' }), area: '中部' }
];
const aqfSeen = m => Object.fromEntries([...m].map(([d, v]) => [d, v.aqi]));

test('AQI forecast, the old shape (until 2026-11-10): one row a day, 3 days', () => {
  assert.deepEqual(aqfSeen(aqfDays(aqfOld, '北部')), { '2026-11-09': 45, '2026-11-10': 60, '2026-11-11': 70 });
  assert.deepEqual(aqfDays(aqfOld, '北部').get('2026-11-10'), { aqi: 60, level: '普通', main: '臭氧八小時' });
  // A copy kept before the change (no publishtime, no timeperiod) reads the same.
  const kept = aqfOld.map(({ publishtime, ...r }) => r);
  assert.deepEqual(aqfSeen(aqfDays(kept, '北部')), aqfSeen(aqfDays(aqfOld, '北部')));
});

test('AQI forecast, the new shape (from 2026-11-10): 4 days, the first is its 全日 row', () => {
  const m = aqfDays(aqfNew, '北部');
  assert.deepEqual(aqfSeen(m), { '2026-11-10': 85, '2026-11-11': 55, '2026-11-12': 50, '2026-11-13': 65 });
  assert.equal(m.size, 4, 'one entry a day: 上午 and 下午 are not days of their own');
  assert.deepEqual(m.get('2026-11-10'), { aqi: 85, level: '普通', main: '臭氧八小時' });
  // Whichever order MOENV lists the three rows in, the day is the 全日 one.
  const shuffled = [aqfNew[1], aqfNew[2], aqfNew[0], ...aqfNew.slice(3)];
  assert.equal(aqfDays(shuffled, '北部').get('2026-11-10').aqi, 85);
  const lowWhole = aqfNew.map(r => (r.timeperiod === '全日' && r.forecastdate === '2026-11-10' && r.area === '北部' ? { ...r, aqi: '75' } : r));
  assert.equal(aqfDays([lowWhole[1], lowWhole[2], lowWhole[0]], '北部').get('2026-11-10').aqi, 75, 'MOENV\'s 全日 stands, even under a half');
  // No 全日 row (a cut-off list): the day's worst half, still one entry.
  assert.deepEqual(aqfDays([aqfNew[1], aqfNew[2]], '北部').get('2026-11-10'), { aqi: 85, level: '普通', main: '臭氧八小時' });
  assert.equal(aqfDays([aqfNew[1]], '北部').get('2026-11-10').aqi, 40);
  // Another area's rows never mix in.
  assert.deepEqual(aqfSeen(aqfDays(aqfNew, '中部')), { '2026-11-10': 130 });
});

test('AQI forecast across the change: the newest issue has the day, the older fills today', () => {
  // An evening issue starts tomorrow; the morning's (in the old shape) still has today.
  const evening = [
    aqfRow('2026-11-10 16:30', '2026-11-11', 58, { timeperiod: '全日' }),
    aqfRow('2026-11-10 16:30', '2026-11-11', 30, { timeperiod: '上午' }),
    aqfRow('2026-11-10 16:30', '2026-11-11', 58, { timeperiod: '下午' }),
    aqfRow('2026-11-10 16:30', '2026-11-12', 52, { timeperiod: '全日' })
  ];
  const morningOld = [aqfRow('2026-11-10 10:30', '2026-11-10', 80), aqfRow('2026-11-10 10:30', '2026-11-11', 66)];
  assert.deepEqual(aqfSeen(aqfDays([...evening, ...morningOld], '北部')), { '2026-11-10': 80, '2026-11-11': 58, '2026-11-12': 52 });
  // Listed oldest first, the newest issue still wins.
  assert.deepEqual(aqfSeen(aqfDays([...morningOld, ...evening], '北部')), { '2026-11-10': 80, '2026-11-11': 58, '2026-11-12': 52 });
});

test('the air card\'s forecast reads the new shape: 4 days, no day twice', () => {
  const sites = fx('moenv-aqi');
  const s = sites.find(x => x.county === '臺北市');
  const now = Date.parse('2026-11-10T11:00:00+08:00');
  const realNow = Date.now;
  Date.now = () => now;
  try {
    const air = parseAir(sites, aqfNew, num(s.latitude), num(s.longitude), '臺北市');
    assert.equal(air.forecast.area, '北部');
    assert.deepEqual(air.forecast.days.map(d => [d.date, d.aqi]), [['2026-11-10', 85], ['2026-11-11', 55], ['2026-11-12', 50], ['2026-11-13', 65]]);
    assert.equal(air.forecast.today.aqi, 85);
    assert.equal(air.forecast.tomorrow.aqi, 55);
    // Blended with no Google hours: MOENV's 4 days as they are.
    assert.deepEqual(airForecast(air, null, now).days.map(d => d.aqi), [85, 55, 50, 65]);
    const old = parseAir(sites, aqfOld, num(s.latitude), num(s.longitude), '臺北市');
    assert.deepEqual(old.forecast.days.map(d => [d.date, d.aqi]), [['2026-11-09', 45], ['2026-11-10', 60], ['2026-11-11', 70]]);
  } finally {
    Date.now = realNow;
  }
});

test('the first hours start from the station and fade back to the blend by ANCHOR_H', async () => {
  const { anchorHours, tempAt, ANCHOR_H } = await import('../weather.js');
  const H = 3_600_000;
  const t0 = Date.parse('2026-11-10T10:00:00+08:00');
  const now = t0 + 20 * 60_000;
  const hours = Array.from({ length: 10 }, (_, i) => ({ t: t0 + i * H, temp: 19 + i * 0.3, feels: 18 + i * 0.3 }));
  const raw = hours.map(h => h.temp);
  assert.ok(Math.abs(tempAt(hours, now) - 19.1) < 1e-9, 'between the hours either side');
  assert.equal(anchorHours(hours, 18.1, now), -1);
  assert.equal(hours[0].temp, 18, 'the hour under way: the whole error');
  assert.equal(hours[0].feels, 17);
  assert.ok(hours[1].temp < raw[1] && hours[1].temp > raw[1] - 1, 'fading');
  for (let i = ANCHOR_H + 1; i < 10; i++) assert.equal(hours[i].temp, raw[i], `${i} h on: the blend as it was`);
  const odd = hours.map(h => ({ ...h }));
  assert.equal(anchorHours(odd, 30, now), 0, 'a station 10° off is an oddity, left alone');
  assert.equal(anchorHours(odd, null, now), 0);
});

test("a place's usual error comes off the hours, fading in over ANCHOR_H, never past BIAS_MAX", async () => {
  const { biasHours, ANCHOR_H, BIAS_MAX } = await import('../weather.js');
  const H = 3_600_000;
  const now = Date.parse('2026-11-17T10:20:00+08:00');
  const t0 = now - 20 * 60_000;
  const make = () => Array.from({ length: 10 }, (_, i) => ({ t: t0 + i * H, temp: 20, feels: 19 }));
  const hours = make();
  assert.equal(biasHours(hours, { v: 1.2, n: 30 }, now), 1.2);
  assert.equal(hours[0].temp, 20, 'the hour under way is the station\'s');
  assert.ok(hours[1].temp < 20 && hours[1].temp > 18.8, 'fading in');
  for (let i = ANCHOR_H + 1; i < 10; i++) assert.equal(hours[i].temp, 18.8, `${i} h on: the whole correction`);
  assert.equal(hours[9].feels, 17.8);
  for (const bias of [{ v: 1.2, n: 10 }, { v: BIAS_MAX + 0.5, n: 99 }, null, { v: 'x', n: 99 }]) {
    const h = make();
    assert.equal(biasHours(h, bias, now), 0, JSON.stringify(bias));
    assert.ok(h.every(x => x.temp === 20));
  }
});

test('a whole cell takes its place\'s correction off the hours shown, never off the hours scored', async () => {
  const { kvPut, cellOf } = await import('../weather.js');
  const lat = 25.034;
  const lon = 121.565;
  const plain = await buildCell({ ...env, RATE_LIMIT_KV: memKv() }, lat, lon, { fetchFn: upstream(), now: NOW });
  const e = { ...env, RATE_LIMIT_KV: memKv() };
  await kvPut(e, `weather:skill:${cellOf(lat, lon)}`, { snaps: [], days: {}, bias: { v: 1, n: 40 } }, 3600);
  const fixed = await buildCell(e, lat, lon, { fetchFn: upstream(), now: NOW });
  const far = plain.resp.hours.findIndex(h => h.t > NOW + 7 * 3_600_000 && h.temp != null);
  assert.ok(far > 0);
  assert.equal(fixed.resp.hours[far].temp, Math.round((plain.resp.hours[far].temp - 1) * 10) / 10);
  assert.deepEqual(fixed.bySource.hours.map(h => h.out), plain.bySource.hours.map(h => h.out), 'scored before the correction');
});

test('a whole cell: the hours carry the measured "now", today holds it, the served hours are kept for scoring', async () => {
  const e = { ...env, RATE_LIMIT_KV: memKv() };
  const { resp, bySource } = await buildCell(e, 25.034, 121.565, { fetchFn: upstream(), now: NOW });
  const next = resp.hours.find(h => h.t > NOW);
  const cur = [...resp.hours].reverse().find(h => h.t <= NOW);
  const at = cur.temp + ((next.temp - cur.temp) * (NOW - cur.t)) / (next.t - cur.t);
  assert.ok(Math.abs(at - resp.now.temp) < 0.15, `the track at now (${at}) is the big number (${resp.now.temp})`);
  const today = resp.days.find(d => d.date === twDay(NOW));
  assert.ok(today.hi >= resp.now.temp && today.lo <= resp.now.temp);
  assert.ok(bySource.hours.every(h => 'out' in h));
  // A day the hours cover whole reads its high and low from them (the day sheet's marks, the 10 days).
  const whole = resp.days.filter(d => resp.hours.filter(h => twDay(h.t) === d.date && h.temp != null).length >= 22 && d.date !== twDay(NOW));
  assert.ok(whole.length >= 1);
  for (const d of whole) {
    const t = resp.hours.filter(h => twDay(h.t) === d.date).map(h => h.temp);
    assert.equal(d.hi, Math.max(...t), d.date);
    assert.equal(d.lo, Math.min(...t), d.date);
  }
});
