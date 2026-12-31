// ---- Orbit Transit (交通) ------------------------------------------------------------
import { isDay, isClock, text, rid, obj, fail, schema, S, N, B, RO, RW, DEL, WEEK, coords } from './common.js';

export function transitTools({ view, edit }) {
  const PLACE_ICONS = ['home', 'work', 'school', 'pin', 'star'];
  const transitEdit = (ctx, fn) =>
    edit(ctx, 'transit', (v, now) => {
      const out = fn(v, now);
      out.value.t = now;
      return out;
    });
  const placeRef = (v, ref) => (Array.isArray(v.places) ? v.places : []).find(p => p.id === ref || p.name === ref) || null;
  const transit = [
    {
      name: 'transit_saved',
      title: 'Orbit Transit: saved places, trips and stops',
      description: 'Orbit Transit (交通): the saved places (家, 公司, 學校…), saved trips (where to, the time and days it’s taken), the bus stops followed in groups, and the travel settings (which modes, TPASS, YouBike).',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'transit', v => ({
          places: (v.places || []).map(p => ({ id: p.id, name: p.name, icon: p.icon, lat: p.lat, lon: p.lon, ...(p.address ? { address: p.address } : {}) })),
          trips: (v.saved || []).map(s => ({ id: s.id, name: s.name, from: s.from?.name || '目前位置', to: s.to?.name, ...(s.time ? { time: s.time, by: s.by } : {}), ...(s.days?.length ? { days: s.days.map(d => `星期${WEEK[d]}`) } : {}), ...(s.date ? { date: s.date } : {}) })),
          stops: (v.groups || []).map(g => ({ group: g.name, items: (g.items || []).map(i => [i.route, i.stop, i.headsign].filter(Boolean).join(' · ')) })),
          prefs: v.prefs || {}
        }))
    },
    {
      name: 'transit_place_add',
      title: 'Orbit Transit: save a place',
      description: 'Save a place in Orbit Transit (up to 20): a name, its coordinates (lat/lon in Taiwan; look them up, don’t guess), an icon (home, work, school, pin, star) and an address if known.',
      inputSchema: schema({ name: S('Name, ≤20 characters'), lat: N('Latitude'), lon: N('Longitude'), icon: S('home | work | school | pin | star', { enum: PLACE_ICONS }), address: S('Address') }, ['name', 'lat', 'lon']),
      annotations: RW,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          v.places = Array.isArray(v.places) ? v.places : [];
          if (v.places.length >= 20) fail('Orbit Transit keeps 20 places; remove one first.');
          const p = { id: rid('pl'), name: text(a.name, 20) || fail('name is needed.'), icon: PLACE_ICONS.includes(a.icon) ? a.icon : 'pin', ...coords(a.lat, a.lon), ...(a.address ? { address: text(a.address, 80) } : {}) };
          v.places.push(p);
          return { value: v, result: { saved: p } };
        })
    },
    {
      name: 'transit_place_remove',
      title: 'Orbit Transit: remove a saved place',
      description: 'Remove a saved place in Orbit Transit by its id or exact name.',
      inputSchema: schema({ place: S('Its id or name') }, ['place']),
      annotations: DEL,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          const p = placeRef(v, a.place) || fail(`No saved place "${a.place}".`);
          v.places = v.places.filter(x => x !== p);
          return { value: v, result: { removed: p.name } };
        })
    },
    {
      name: 'transit_trip_add',
      title: 'Orbit Transit: save a trip',
      description: 'Save a trip in Orbit Transit (up to 20), shown with its next departures: where to (a saved place’s name, or a name with lat/lon), from (a saved place, or left out for wherever the phone is), and optionally a time (HH:MM) to depart or arrive by, the weekdays it’s taken (0 Sunday … 6 Saturday) or one date.',
      inputSchema: schema({ name: S('Name, ≤20 characters'), to: S('A saved place’s name, or a destination name with toLat/toLon'), toLat: N('Destination latitude'), toLon: N('Destination longitude'), from: S('A saved place’s name (default: where the phone is)'), time: S('HH:MM'), by: S('depart | arrive', { enum: ['depart', 'arrive'] }), days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Weekdays, 0 Sunday … 6 Saturday' }, date: S('One day, YYYY-MM-DD') }, ['to']),
      annotations: RW,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          v.saved = Array.isArray(v.saved) ? v.saved : [];
          if (v.saved.length >= 20) fail('Orbit Transit keeps 20 trips; remove one first.');
          const pt = (ref, lat, lon) => {
            const p = placeRef(v, ref);
            if (p) return { name: p.name, lat: p.lat, lon: p.lon };
            if (lat == null) fail(`"${ref}" isn’t a saved place: give its lat/lon too.`);
            return { name: text(ref, 30), ...coords(lat, lon) };
          };
          const to = pt(a.to, a.toLat, a.toLon);
          const from = a.from ? pt(a.from) : null;
          if (a.time != null && !isClock(a.time)) fail('time is HH:MM.');
          if (a.date != null && !isDay(a.date)) fail('date is YYYY-MM-DD.');
          const s = { id: rid('tr'), name: text(a.name, 20) || to.name, from, to, time: a.time || '', by: a.by === 'arrive' ? 'arrive' : 'depart', days: [...new Set((a.days || []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort(), date: a.date || '' };
          v.saved.push(s);
          return { value: v, result: { saved: { id: s.id, name: s.name, from: from?.name || '目前位置', to: to.name, time: s.time, by: s.by, days: s.days, date: s.date } } };
        })
    },
    {
      name: 'transit_trip_remove',
      title: 'Orbit Transit: remove a saved trip',
      description: 'Remove a saved trip in Orbit Transit by its id or exact name (from transit_saved).',
      inputSchema: schema({ trip: S('Its id or name') }, ['trip']),
      annotations: DEL,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          const s = (v.saved || []).find(x => x.id === a.trip || x.name === a.trip) || fail(`No saved trip "${a.trip}".`);
          v.saved = v.saved.filter(x => x !== s);
          return { value: v, result: { removed: s.name } };
        })
    },
    {
      name: 'transit_prefs_set',
      title: 'Orbit Transit: travel settings',
      description: 'Change Orbit Transit’s route settings: which modes to use (bus, tra 台鐵, hsr 高鐵, metro 捷運, bike YouBike), whether the person has a TPASS, and which maps app opens (google or apple). Only what’s given changes.',
      inputSchema: schema({ bus: B('Buses'), tra: B('台鐵'), hsr: B('高鐵'), metro: B('捷運'), bike: B('YouBike'), tpass: B('Has a TPASS'), maps: S('google | apple', { enum: ['google', 'apple'] }) }),
      annotations: RW,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          const prefs = (v.prefs = obj(v.prefs));
          prefs.modes = obj(prefs.modes);
          for (const k of ['bus', 'tra', 'hsr', 'metro', 'bike']) if (typeof a[k] === 'boolean') prefs.modes[k] = a[k];
          if (typeof a.tpass === 'boolean') prefs.tpass = a.tpass;
          if (a.maps) prefs.maps = a.maps === 'apple' ? 'apple' : 'google';
          return { value: v, result: { prefs } };
        })
    }
  ];
  return transit;
}
