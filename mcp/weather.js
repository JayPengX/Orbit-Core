// ---- Orbit Weather (天氣) ------------------------------------------------------------
// The forecast, 我的行程 and days off are Orbit Weather's own answers (its ask.mjs, asked through
// ctx.deps.ask); the pins are read and changed here, as the app does.
import { isClock, text, rid, obj, fail, schema, S, N, B, L, RO, RW, DEL, WEEK, coords, askFor, dayArg } from './common.js';

export function weatherTools({ current, pub, view, edit }) {
  const livePins = v => (Array.isArray(v.pins) ? v.pins : []).filter(p => !(obj(v.gone)[p.id] >= (p.t || 0)));
  const shownPin = p => ({ id: p.id, name: p.name, ...(p.county ? { county: p.county } : {}), ...(p.town ? { town: p.town } : {}), lat: p.lat, lon: p.lon, ...(p.days?.length ? { days: p.days.map(d => `星期${WEEK[d]}`), from: p.from, to: p.to } : {}), ...(p.home ? { home: true } : {}) });
  const pinOf = (v, ref) => livePins(v).find(p => p.id === ref || p.name === ref) || fail(`No pinned place "${ref}". Call weather_pins.`);
  const weatherEdit = (ctx, fn) =>
    edit(ctx, 'weather', (v, now) => {
      const out = fn(v, now);
      out.value.t = now;
      return out;
    });
  const pinFields = (p, a, now) => {
    if (a.name != null) p.name = text(a.name, 20) || fail('name can’t be empty.');
    if (a.lat != null || a.lon != null) Object.assign(p, coords(a.lat ?? p.lat, a.lon ?? p.lon));
    if (a.county != null) p.county = text(a.county, 10);
    if (a.town != null) p.town = text(a.town, 10);
    if (a.days != null) p.days = [...new Set(a.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (a.from != null) p.from = isClock(a.from) ? a.from : fail('from is HH:MM.');
    if (a.to != null) p.to = isClock(a.to) ? a.to : fail('to is HH:MM.');
    p.t = now;
    return p;
  };
  const PIN_PROPS = { name: S('Name, ≤20 characters'), at: S('Where: an address, a landmark or a 鄉鎮市區 (found for you)'), lat: N('Latitude'), lon: N('Longitude'), county: S('縣市, e.g. 新竹縣'), town: S('鄉鎮市區, e.g. 竹東鎮'), days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Weekdays the person is there, 0 Sunday … 6 Saturday' }, from: S('HH:MM they arrive (default 07:00)'), to: S('HH:MM they leave (default 17:00)') };
  const ask = (ctx, q, args) => askFor(ctx, 'weather', 'weather', q, args);
  // The place meant: a pin by its name, a spot, any place by its words, else the home pin.
  const whereOf = async (a, ctx) => {
    if (a.lat != null && a.lon != null) return coords(a.lat, a.lon);
    const { value } = await current(ctx, 'weather').catch(e => (a.place ? { value: null } : Promise.reject(e)));
    const pins = value ? livePins(value) : [];
    const p = a.pin ? pinOf(value || {}, a.pin) : a.place ? pins.find(x => x.name === a.place) : pins.find(x => x.home) || pins[0];
    if (p) return { name: p.name, lat: p.lat, lon: p.lon };
    return a.place ? { place: text(a.place, 80) } : fail('No place is pinned in Orbit Weather: give place (a 縣市/鄉鎮市區, an address or a landmark), or ask where the person is.');
  };
  // An address or a name → its spot, and its township when the address says it.
  const found = async (at, ctx) => {
    const towns = (await pub(ctx, 'weatherTowns')) || [];
    const want = String(at).replace(/台/g, '臺').replace(/\s+/g, '');
    const t = towns.find(([c, tn]) => `${c}${tn}` === want || tn === want);
    if (t) return { lat: t[2], lon: t[3], county: t[0], town: t[1] };
    const p = await askFor(ctx, 'transit', 'transit', 'point', { place: { name: text(at, 80) } });
    const said = String(p.address || '').replace(/台/g, '臺');
    const own = towns.find(([c, tn]) => said.includes(`${c}${tn}`));
    return { ...coords(p.lat, p.lon), ...(own ? { county: own[0], town: own[1] } : {}) };
  };
  const weather = [
    {
      name: 'weather_forecast',
      title: 'Weather: the forecast, and rain in the next two hours',
      description:
        'The weather at any place in Taiwan, as Orbit Weather shows it: now, whether rain is coming in the next two hours (from the radar: when, how hard, when it stops), warnings, what to wear and bring, the hours ahead, ten days, and the air. `date` gives one day in full with its 24 hours, sunrise and moon. `my_day: true` follows the person’s own day, each hour at the place they’re pinned to be (我的行程). Without a place: their home pin. Use for “等一下會下雨嗎”, “Do I need an umbrella tomorrow”, “週六墾丁天氣”.',
      inputSchema: schema({ place: S('Any place in Taiwan: 竹北市, Tainan, an address or a landmark (墾丁, 台北101)'), pin: S('A pinned place’s name (家, 學校…)'), lat: N('Latitude'), lon: N('Longitude'), date: S('One day in full: YYYY-MM-DD, or today / tomorrow (up to 9 days ahead)'), hours: N('How many hours ahead, 0–72 (default 24)'), my_day: B('The person’s own day, place by place') }),
      annotations: RO,
      run: async (a, ctx) => {
        const day = { ...(a.date ? { date: dayArg(a.date, ctx.deps.now()) } : {}), ...(a.hours != null ? { hours: a.hours } : {}) };
        if (!a.my_day) return ask(ctx, 'forecast', { ...(await whereOf(a, ctx)), ...day });
        const { value } = await current(ctx, 'weather');
        // (The places and hours of the day alone, never the account's: docs/PRIVACY.md.)
        const pins = livePins(value || {}).map(p => ({ name: p.name, lat: p.lat, lon: p.lon, ...(p.days?.length ? { days: p.days, from: p.from, to: p.to } : {}), ...(p.home ? { home: true } : {}) }));
        if (!pins.some(p => p.days)) fail('Their day can’t be followed yet: no pinned place has the hours they’re there. Set them with weather_pin_edit (days, from, to), or ask for one place.');
        return ask(ctx, 'plan', { pins, ...day });
      }
    },
    {
      name: 'weather_dayoff',
      title: 'Weather: 停班停課, typhoon days off',
      description: 'Whether work and school are off for a typhoon or rain (停班停課, 颱風假) in a county or town: the government’s own announcement for today and tomorrow, and while a typhoon warning is out and nothing is decided, the chance of a day off. Use for “明天放颱風假嗎”, “新竹停課了嗎”. Without a place: the person’s home pin. For the weather itself, use weather_forecast.',
      inputSchema: schema({ place: S('A 縣市 or 鄉鎮市區: 花蓮縣, 竹北市'), pin: S('A pinned place’s name') }),
      annotations: RO,
      run: async (a, ctx) => ask(ctx, 'dayoff', await whereOf(a, ctx))
    },
    {
      name: 'weather_pins',
      title: 'Weather: pinned places',
      description: 'The places the person pinned in Orbit Weather (up to 8), in their order, each with the weekdays and hours they’re there (for its rain alerts and 我的行程), and the time the morning’s weather notice comes. Call it before changing any.',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) => view(ctx, 'weather', v => ({ pins: livePins(v).map(shownPin), morningWeather: isClock(v.brief) ? v.brief : '06:30' }))
    },
    {
      name: 'weather_pin_add',
      title: 'Weather: pin a place',
      description: 'Pin a place in Orbit Weather (up to 8): a name, where it is (`at`: an address, a landmark or a township, found for you; or lat and lon), and the weekdays and hours the person is there, which bring its rain alerts and put it in 我的行程. Use for “把公司加到天氣，週一到週五 9 點到 6 點”.',
      inputSchema: schema(PIN_PROPS, ['name']),
      annotations: RW,
      run: async (given, ctx) => {
        if (given.at == null && given.lat == null) fail('Where is it? Give at: an address, a landmark or a 鄉鎮市區.');
        const a = given.lat == null ? { ...given, ...(await found(given.at, ctx)) } : given;
        return weatherEdit(ctx, (v, now) => {
          if (livePins(v).length >= 8) fail('Orbit Weather pins 8 places; remove one first.');
          const p = pinFields({ id: rid('p', 6), from: '07:00', to: '17:00', days: [] }, a, now);
          v.pins = [...(Array.isArray(v.pins) ? v.pins : []), p];
          return { value: v, result: { pinned: shownPin(p) } };
        });
      }
    },
    {
      name: 'weather_pin_edit',
      title: 'Weather: change a pinned place, their order, or the morning notice',
      description: 'Change a pinned place in Orbit Weather (`pin`: its name or id): its name, where it is, or the weekdays and hours the person is there. Or, without `pin`: `order`, every pin’s name in the order wanted, and `morning`, when the morning’s weather notice comes. Only what’s given changes. Use for “早晨天氣改成六點”, “把學校排第一個”.',
      inputSchema: schema({ pin: S('The pin’s name or id'), ...PIN_PROPS, order: L('Pins’ names or ids, first to last'), morning: S('HH:MM of the morning’s notice') }),
      annotations: RW,
      run: async (given, ctx) => {
        if (!given.pin && !given.order && !given.morning) fail('Give pin and what to change, or order, or morning.');
        if (given.morning && !isClock(given.morning)) fail('morning is HH:MM.');
        const a = given.pin && given.at && given.lat == null ? { ...given, ...(await found(given.at, ctx)) } : given;
        return weatherEdit(ctx, (v, now) => {
          const out = {};
          if (a.pin) out.changed = shownPin(pinFields(pinOf(v, a.pin), a, now));
          if (a.order) {
            const first = a.order.map(r => pinOf(v, r));
            v.pins = [...new Set([...first, ...v.pins])];
            out.order = livePins(v).map(p => p.name);
          }
          if (a.morning) {
            v.brief = a.morning;
            v.st = now;
            out.morningWeather = a.morning;
          }
          return { value: v, result: out };
        });
      }
    },
    {
      name: 'weather_pin_remove',
      title: 'Weather: unpin a place',
      description: 'Remove a pinned place from Orbit Weather by its name or id; its rain alerts stop.',
      inputSchema: schema({ pin: S('The pin’s id or name') }, ['pin']),
      annotations: DEL,
      run: (a, ctx) =>
        weatherEdit(ctx, (v, now) => {
          const p = pinOf(v, a.pin);
          v.pins = v.pins.filter(x => x.id !== p.id);
          v.gone = { ...obj(v.gone), [p.id]: now };
          return { value: v, result: { removed: p.name } };
        })
    }
  ];
  return weather;
}
