// ---- Orbit Weather (天氣) ------------------------------------------------------------
import { TPE, dayOf, isClock, text, rid, obj, fail, schema, S, N, RO, RW, DEL, WEEK, coords } from './common.js';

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
  const PIN_PROPS = { name: S('Name, ≤20 characters'), lat: N('Latitude'), lon: N('Longitude'), county: S('縣市, e.g. 新竹縣'), town: S('鄉鎮市區, e.g. 竹東鎮'), days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Weekdays the person is there, 0 Sunday … 6 Saturday' }, from: S('HH:MM they arrive (default 07:00)'), to: S('HH:MM they leave (default 17:00)') };
  // The forecast the app shows (weather.js cellForecast, the same cell and cache), said plainly.
  const twClock = t => new Date(t + TPE).toISOString().slice(11, 16);
  const condText = c => (c && typeof c === 'object' ? c.text || '' : c || '');
  function forecastOf(r, now) {
    const hours = (r.hours || []).filter(h => h.t + 3_600_000 > now).slice(0, 24);
    return {
      place: r.place ? `${r.place.county || ''}${r.place.town || ''}` : null,
      ...(r.headline ? { summary: r.headline } : {}),
      now: r.now ? { temp: r.now.temp, feels: r.now.feels, humidity: r.now.humidity, condition: condText(r.now.condition), ...(r.now.rain1h != null ? { rainLastHour: r.now.rain1h } : {}), ...(r.now.uv != null ? { uv: r.now.uv } : {}) } : null,
      alerts: (r.alerts || []).map(a => ({ title: a.title, ...(a.text ? { text: text(a.text, 300) } : {}), ...(a.to ? { until: `${dayOf(a.to)} ${twClock(a.to)}` } : {}) })),
      advice: (r.advice || []).map(x => x.text).filter(Boolean),
      hours: hours.map(h => ({ time: `${dayOf(h.t) === dayOf(now) ? '' : '明天 '}${twClock(h.t)}`, temp: h.temp, rain: h.pop, condition: condText(h.condition) })),
      days: (r.days || []).slice(0, 7).map(d => ({ date: d.date, weekday: `星期${WEEK[new Date(`${d.date}T00:00:00Z`).getUTCDay()]}`, high: d.hi, low: d.lo, rain: d.pop, condition: condText(d.day?.condition) })),
      ...(r.air?.aqi != null ? { air: { aqi: r.air.aqi, level: r.air.level, ...(r.air.station?.name ? { station: r.air.station.name } : {}) } } : {}),
      units: '°C; rain is the chance in %'
    };
  }
  const weather = [
    {
      name: 'weather_forecast',
      title: 'Orbit Weather: the forecast',
      description: 'The forecast Orbit Weather shows for a place: now (temperature, feels like, humidity, the sky), CWA warnings, the app’s advice (umbrella, sunscreen, what to wear), the next 24 hours and 7 days (high, low, chance of rain), and the air (AQI). `pin`: a pinned place by name or id (default 家, the home pin, else the first); or `place`: any 縣市/鄉鎮 in Taiwan (竹北市, 臺北市大安區…); or lat and lon.',
      inputSchema: schema({ pin: S('A pinned place’s name or id (家, 學校…)'), place: S('A 縣市 or 鄉鎮市區 in Taiwan'), lat: N('Latitude'), lon: N('Longitude') }),
      annotations: RO,
      run: async (a, ctx) => {
        const now = ctx.deps.now();
        let at = null;
        let name = '';
        if (a.lat != null && a.lon != null) {
          if (!(Math.abs(a.lat) <= 90 && Math.abs(a.lon) <= 180)) fail('lat and lon are a place’s coordinates.');
          at = { lat: Number(a.lat), lon: Number(a.lon) };
        } else if (a.place) {
          const want = String(a.place).replace(/台/g, '臺').replace(/\s+/g, '');
          const towns = (await pub(ctx, 'weatherTowns')) || [];
          const t = towns.find(([c, tn]) => `${c}${tn}` === want || tn === want) || towns.find(([c, tn]) => `${c}${tn}`.includes(want)) || towns.find(([c]) => c === want);
          if (!t) fail(`No place "${a.place}" in Taiwan’s 鄉鎮市區.`);
          at = { lat: t[2], lon: t[3] };
          name = `${t[0]}${t[1]}`;
        } else {
          const { value } = await current(ctx, 'weather');
          const pins = value ? livePins(value) : [];
          const p = a.pin ? pinOf(value || {}, a.pin) : pins.find(x => x.home) || pins[0];
          if (!p) fail('No place pinned in Orbit Weather: give place (a 縣市/鄉鎮) instead.');
          at = { lat: p.lat, lon: p.lon };
          name = p.name;
        }
        const r = await pub(ctx, 'weatherAt', at.lat, at.lon);
        if (!r || (!r.hours && !r.now)) fail('The forecast can’t be read just now; try again in a minute.');
        return { for: name || null, ...forecastOf(r, now) };
      }
    },
    {
      name: 'weather_pins',
      title: 'Orbit Weather: pinned places',
      description: 'Orbit Weather (天氣): the places pinned for forecasts (up to 8), each with its 縣市/鄉鎮, coordinates, and the weekdays and hours the person is there (for its rain alerts).',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) => view(ctx, 'weather', v => ({ pins: livePins(v).map(shownPin) }))
    },
    {
      name: 'weather_pin_add',
      title: 'Orbit Weather: pin a place',
      description: 'Pin a place in Orbit Weather (up to 8): a name and its coordinates in Taiwan (look them up), its 縣市 and 鄉鎮市區 if known, and the weekdays and hours the person is there.',
      inputSchema: schema(PIN_PROPS, ['name', 'lat', 'lon']),
      annotations: RW,
      run: (a, ctx) =>
        weatherEdit(ctx, (v, now) => {
          if (livePins(v).length >= 8) fail('Orbit Weather pins 8 places; remove one first.');
          const p = pinFields({ id: rid('p', 6), from: '07:00', to: '17:00', days: [] }, a, now);
          v.pins = [...(Array.isArray(v.pins) ? v.pins : []), p];
          return { value: v, result: { pinned: shownPin(p) } };
        })
    },
    {
      name: 'weather_pin_edit',
      title: 'Orbit Weather: change a pinned place',
      description: 'Change a pinned place in Orbit Weather (by id or name): its name, place, or the weekdays and hours the person is there. Only what’s given changes.',
      inputSchema: schema({ pin: S('The pin’s id or name'), ...PIN_PROPS }, ['pin']),
      annotations: RW,
      run: (a, ctx) =>
        weatherEdit(ctx, (v, now) => {
          const p = pinFields(pinOf(v, a.pin), a, now);
          return { value: v, result: { changed: shownPin(p) } };
        })
    },
    {
      name: 'weather_pin_remove',
      title: 'Orbit Weather: unpin a place',
      description: 'Remove a pinned place from Orbit Weather by id or name.',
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
