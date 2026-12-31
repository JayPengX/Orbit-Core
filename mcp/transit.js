// ---- Orbit Transit (交通) ------------------------------------------------------------
// Trips, buses, trains, metro, YouBike and notices are Orbit Transit's own answers (its ask.mjs, asked
// through ctx.deps.ask): a question is two points or a stop's name, never whose. What the person
// keeps (places, trips, followed stops, 偏好) is read and changed here, as the app does.
import { isDay, isClock, text, rid, obj, fail, schema, S, N, B, L, RO, RW, DEL, WEEK, coords, askFor, dayArg } from './common.js';
import { sessionLimited } from '../orbit-token.js';

const PLACE_ICONS = ['home', 'work', 'school', 'pin', 'star'];
const MODES = ['bus', 'tra', 'hsr', 'metro', 'bike'];
// A trip planned reads the timetables and Google a hundred times: so many of them a person.
export const PLANS = { minute: 5, day: 60 };
const PLACE = 'a saved place’s name (家, 公司…), any place, address or station in Taiwan, or “lat,lon”';

export function transitTools({ current, view, edit, finder }) {
  const ask = (ctx, q, args) => askFor(ctx, 'transit', 'transit', q, args);
  const transitEdit = (ctx, fn) =>
    edit(ctx, 'transit', async (v, now) => {
      const out = await fn(v, now);
      out.value.t = now;
      return out;
    });
  const saved = async ctx => obj((await current(ctx, 'transit').catch(() => null))?.value);
  const listOf = (v, k) => (Array.isArray(v?.[k]) ? v[k] : []);
  const only = l => (l.length === 1 ? l[0] : null);
  const same = (a, b) => String(a || '').replace(/台/g, '臺').trim().toLowerCase() === String(b || '').replace(/台/g, '臺').trim().toLowerCase();
  const tai = s => String(s || '').replace(/台/g, '臺').toLowerCase();
  // (By its id or name; to change one, the only one with those words in its name will do.)
  const placeRef = (v, ref, near = false) => listOf(v, 'places').find(p => p.id === ref || same(p.name, ref)) || (near && only(listOf(v, 'places').filter(p => tai(p.name).includes(tai(ref))))) || null;
  const tripRef = (v, ref, near = false) => listOf(v, 'saved').find(x => x.id === ref || same(x.name, ref) || same(x.to?.name, ref)) || (near && only(listOf(v, 'saved').filter(x => tai(`${x.name} ${x.to?.name}`).includes(tai(ref))))) || null;
  // A place as the person says it → what's asked: theirs by its name, a spot, or the words themselves.
  const spot = (v, ref) => {
    const p = placeRef(v, ref);
    if (p) return { name: p.name, lat: p.lat, lon: p.lon };
    const at = /^\s*(-?\d+(?:\.\d+)?)\s*[,，]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(ref || ''));
    return at ? { name: '', ...coords(at[1], at[2]) } : { name: text(ref, 80) };
  };
  const home = v => listOf(v, 'places').find(p => p.icon === 'home') || listOf(v, 'places')[0] || null;
  const nearOf = v => (home(v) ? { near: { lat: home(v).lat, lon: home(v).lon } } : {});
  const tripShown = s => ({ id: s.id, name: s.name, from: s.from?.name || '目前位置', to: s.to?.name, ...(s.time ? { time: s.time, by: s.by } : {}), ...(s.back ? { back: s.back } : {}), ...(s.days?.length ? { days: s.days.map(d => `星期${WEEK[d]}`) } : {}), ...(s.date ? { date: s.date } : {}) });
  const planLimit = async ctx => {
    if (sessionLimited(`mcp-plan:${ctx.docId}`, PLANS.minute, 60_000, ctx.deps.now())) fail(`Trips are planned ${PLANS.minute} a minute at most: wait a moment, then ask again.`);
    if (ctx.deps.countDay && (await ctx.deps.countDay(ctx.env, `mcp-plan:${await ctx.deps.sha256Hex(`plan:${ctx.docId}`)}`)) > PLANS.day) fail(`${PLANS.day} trips were planned here today, the day’s limit. The app plans as many as you like.`);
  };

  finder('transit', async (q, ctx) => {
    const v = await saved(ctx);
    const mine = listOf(v, 'places').filter(p => String(p.name).includes(q)).map(p => ({ kind: 'saved place', name: p.name, open: { tool: 'transit_near', args: { place: p.name } } }));
    // (A bus's number, or somewhere to go.)
    if (/^[\p{Script=Han}]{0,4}\d{1,4}\p{Script=Han}{0,3}$/u.test(q) && !/^\d{4}$/.test(q)) return [...mine, { kind: 'bus route', name: q, open: { tool: 'transit_bus', args: { route: q } } }];
    const r = await ask(ctx, 'places', { query: q, limit: 3 }).catch(() => ({ places: [] }));
    return [...mine, ...r.places.map(p => ({ kind: 'place', name: p.name, about: p.address, open: { tool: 'transit_near', args: { place: `${p.lat},${p.lon}` } } }))];
  });

  return [
    {
      name: 'transit_plan',
      title: 'Transit: how to get somewhere',
      description:
        'How to get from one place to another in Taiwan by bus, 台鐵, 高鐵, metro, YouBike and on foot, best way first: when to leave and arrive, each ride with its line, stops and live or timetable time, the changes, walking and fare. Use for “怎麼去台中車站”, “how do I get home”, “last way back tonight”. Names work (家, 台北101, an address). `time` with `by: arrive` is a deadline. It knows the person’s allowed modes and TPASS, not where they are now: ask, or use a saved place.',
      inputSchema: schema(
        {
          to: S(`Where to: ${PLACE}; or a saved trip’s name, which brings its own from and time`),
          from: S(`From where: ${PLACE}`),
          time: S('HH:MM, Taiwan (default now)'),
          by: S('What time means: depart (default) or arrive', { enum: ['depart', 'arrive'] }),
          date: S('YYYY-MM-DD, or today / tomorrow'),
          modes: L('Only these (default: the person’s own settings)', { enum: MODES }),
          limit: N('How many ways, 1–8 (default 4)')
        },
        ['to']
      ),
      annotations: RO,
      run: async (a, ctx) => {
        const v = await saved(ctx);
        const trip = a.from ? null : tripRef(v, a.to);
        const end = trip?.to ? { name: trip.to.name, lat: trip.to.lat, lon: trip.to.lon } : spot(v, a.to);
        const start = a.from ? spot(v, a.from) : trip?.from ? { name: trip.from.name, lat: trip.from.lat, lon: trip.from.lon } : null;
        if (!start) fail(`Where does the trip start? Give from: ${PLACE}.${home(v) ? ` Saved: ${listOf(v, 'places').map(p => p.name).join('、')}.` : ''}`);
        await planLimit(ctx);
        const prefs = obj(v.prefs);
        const only = a.modes?.length ? Object.fromEntries(MODES.map(m => [m, a.modes.includes(m)])) : obj(prefs.modes);
        // (A saved trip's own time, on a day it's taken.)
        const own = trip?.time && !a.time && !a.date ? { time: trip.time, by: trip.by } : {};
        return ask(ctx, 'plan', { from: start, to: end, ...(a.time || own.time ? { time: a.time || own.time, by: a.by || own.by || 'depart' } : {}), ...(a.date ? { date: dayArg(a.date, ctx.deps.now()) } : {}), modes: only, tpass: typeof prefs.tpass === 'string' ? prefs.tpass : '', ebike: prefs.ebike === true, limit: a.limit || 4 });
      }
    },
    {
      name: 'transit_bus',
      title: 'Transit: a bus route, and when the next one comes',
      description:
        'One bus route anywhere in Taiwan (市區公車, 公路客運 and 國道客運): when the next bus reaches a stop, the day’s timetable, every stop each way, whether it’s running, and with `stop` and `to` the fare. Use for “307 什麼時候到板橋”, “100 路末班車幾點”, “where does bus 1610 stop”. Several cities can have the same number: give `city`. For every bus at a stop, use transit_near.',
      inputSchema: schema({ route: S('Number or name: 307, 紅5, 快捷8號, 1610'), city: S('City or county: 台中, Taichung, 新竹縣'), stop: S('Where the person gets on: a stop’s name or part of it'), to: S('Where they get off'), date: S('Another day’s timetable: YYYY-MM-DD, or tomorrow') }, ['route']),
      annotations: RO,
      run: async (a, ctx) => ask(ctx, 'bus', { route: text(a.route, 30), ...(a.city ? { city: text(a.city, 20) } : nearOf(await saved(ctx))), ...(a.stop ? { stop: text(a.stop, 40) } : {}), ...(a.to ? { to: text(a.to, 40) } : {}), ...(a.date ? { date: dayArg(a.date, ctx.deps.now()) } : {}) })
    },
    {
      name: 'transit_rail',
      title: 'Transit: 台鐵, 高鐵 and metro times',
      description:
        'Trains in Taiwan. 台鐵 and 高鐵: `from` and `to` for the trains between two stations with times, delays and fares; `station` alone for its next trains; `train` for one train’s stops and where it is now. Metro (捷運, 輕軌): `metro: true` with `station` for its next trains, first and last, and exits, or with `from` and `to` for the way and minutes. Use for “台北到台中高鐵幾點”, “自強 139 誤點嗎”, “淡水站末班車”, “台北101站幾號出口有電梯”.',
      inputSchema: schema({ from: S('Station to leave from: 台北, 新竹, Taichung'), to: S('Station to go to'), station: S('One station'), train: S('A train’s number: 139, 0833'), metro: B('The metro, not 台鐵 or 高鐵'), system: S('tra 台鐵 or hsr 高鐵 alone', { enum: ['tra', 'hsr'] }), city: S('Which metro, when a name is in two: 台北, 高雄'), time: S('HH:MM (default now)'), by: S('What time means: depart (default) or arrive', { enum: ['depart', 'arrive'] }), date: S('YYYY-MM-DD, or today / tomorrow'), limit: N('How many trains, 1–20 (default 6)') }),
      annotations: RO,
      run: (a, ctx) => {
        const clip = k => (a[k] ? { [k]: text(a[k], 30) } : {});
        if (a.metro) {
          if (!a.station && !a.from) fail('Give the metro station, or from and to.');
          return ask(ctx, 'metro', { station: text(a.station || a.from, 30), ...clip('to'), ...clip('city'), exits: !a.to });
        }
        return ask(ctx, 'rail', { ...clip('from'), ...clip('to'), ...clip('station'), ...clip('train'), ...clip('time'), ...(a.by ? { by: a.by } : {}), ...(a.system ? { sys: a.system } : {}), ...(a.date ? { date: dayArg(a.date, ctx.deps.now()) } : {}), limit: a.limit || 6 });
      }
    },
    {
      name: 'transit_near',
      title: 'Transit: buses, YouBike and stations near a place; what isn’t running',
      description:
        'What’s around a place now: each bus stop with every bus due, YouBike stations with bikes and free docks, and the nearest train and metro stations. `stop` is a bus stop by name, for all its buses. With `notices: true`, instead, what’s stopped or changed today (停駛, 改道, delays) on 台鐵, 高鐵, the metro and a city’s buses. Use for “公館站有哪些公車要來”, “學校附近有 YouBike 嗎”, “今天台鐵正常嗎”.',
      inputSchema: schema({ place: S(`Around where: ${PLACE}`), stop: S('A bus stop’s name'), show: L('Only these', { enum: ['bus', 'bike', 'rail'] }), notices: B('What isn’t running today'), city: S('Notices: which city or county’s buses too'), limit: N('How many of each, 1–12 (default 5)') }),
      annotations: RO,
      run: async (a, ctx) => {
        const v = await saved(ctx);
        if (a.notices) return ask(ctx, 'notices', a.city ? { city: text(a.city, 20) } : a.place ? (p => (p.lat != null ? { near: { lat: p.lat, lon: p.lon } } : { city: p.name }))(spot(v, a.place)) : nearOf(v));
        if (!a.place && !a.stop) fail(`Give place: ${PLACE}; or stop: a bus stop’s name.`);
        return ask(ctx, 'near', { ...(a.place ? { place: spot(v, a.place) } : {}), ...(a.stop ? { stop: text(a.stop, 40) } : {}), ...(a.show?.length ? { show: a.show } : {}), limit: a.limit || 5 });
      }
    },
    {
      name: 'transit_saved',
      title: 'Transit: what the person saved',
      description: 'What the person keeps in Orbit Transit: places (家, 公司, 學校…), trips (where to, the time and days they’re taken), the bus stops they follow in groups, pinned trains, and settings (modes allowed, TPASS, maps app). Call it before changing any, and when “home” or “work” isn’t found. For how to get there, use transit_plan with the name.',
      inputSchema: schema({}),
      annotations: RO,
      run: (a, ctx) =>
        view(ctx, 'transit', v => ({
          places: listOf(v, 'places').map(p => ({ id: p.id, name: p.name, icon: p.icon, lat: p.lat, lon: p.lon, ...(p.address ? { address: p.address } : {}) })),
          trips: listOf(v, 'saved').map(tripShown),
          stops: listOf(v, 'groups').map(g => ({ group: g.name, items: (g.items || []).map(i => [i.route, i.stop, i.headsign].filter(Boolean).join(' · ')) })),
          trains: listOf(v, 'pins').map(p => [p.no ? `${p.type || ''} ${p.no}`.trim() : '', `${p.from?.name} → ${p.to?.name}`].filter(Boolean).join(' · ')),
          prefs: v.prefs || {}
        }))
    },
    {
      name: 'transit_place_add',
      title: 'Transit: save a place, or change one',
      description: 'Save a place in Orbit Transit (up to 20), or change one already saved: `place` is its name or id, and only what’s given changes. Where it is: `at` as an address, a landmark or “lat,lon” (found for you), or lat and lon. icon: home, work, school, pin or star. Use for “把圖書館存成地點”, “我搬家了，改家的地址”.',
      inputSchema: schema({ name: S('Its name, ≤20 characters'), at: S('Address, landmark, station or “lat,lon”'), lat: N('Latitude'), lon: N('Longitude'), icon: S('Its picture', { enum: PLACE_ICONS }), address: S('Address to show'), place: S('Change this saved place instead (name or id)') }),
      annotations: RW,
      run: async (a, ctx) => {
        const found = a.at && a.lat == null ? await ask(ctx, 'point', { place: spot({}, a.at) }) : null;
        const where = a.lat != null ? coords(a.lat, a.lon) : found ? coords(found.lat, found.lon) : null;
        const address = a.address ?? (found && a.at ? found.address || a.at : null);
        return transitEdit(ctx, v => {
          v.places = listOf(v, 'places');
          if (a.place) {
            const p = placeRef(v, a.place, true) || fail(`No saved place "${a.place}". Saved: ${v.places.map(x => x.name).join('、') || 'none'}.`);
            Object.assign(p, a.name ? { name: text(a.name, 20) } : {}, a.icon ? { icon: a.icon } : {}, where || {}, address ? { address: text(address, 80) } : {});
            return { value: v, result: { changed: p } };
          }
          if (v.places.length >= 20) fail('Orbit Transit keeps 20 places; remove one first.');
          if (!where) fail('Where is it? Give at: an address, a landmark or “lat,lon”.');
          const p = { id: rid('pl'), name: text(a.name || found?.name, 20) || fail('name is needed.'), icon: PLACE_ICONS.includes(a.icon) ? a.icon : 'pin', ...where, ...(address ? { address: text(address, 80) } : {}) };
          v.places.push(p);
          return { value: v, result: { saved: p } };
        });
      }
    },
    {
      name: 'transit_place_remove',
      title: 'Transit: remove a saved place',
      description: 'Remove a saved place in Orbit Transit by its name or id (from transit_saved). Trips already saved to it stay.',
      inputSchema: schema({ place: S('Its name or id') }, ['place']),
      annotations: DEL,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          const p = placeRef(v, a.place, true) || fail(`No saved place "${a.place}".`);
          v.places = v.places.filter(x => x !== p);
          return { value: v, result: { removed: p.name } };
        })
    },
    {
      name: 'transit_trip_add',
      title: 'Transit: save a trip, or change one',
      description: 'Save a trip in Orbit Transit (up to 20), shown there with its next departures and a notice when it’s time to leave; or change one (`trip`: its name or id; only what’s given changes). A time to depart or arrive by, the weekdays it’s taken or one date, and the time back. Use for “每天早上八點前到學校，存成行程”. To only look up a way, use transit_plan.',
      inputSchema: schema({ to: S(`Where to: ${PLACE}`), from: S('From where (default: wherever the phone is)'), name: S('Name, ≤20 characters'), time: S('HH:MM'), by: S('What time means: depart (default) or arrive', { enum: ['depart', 'arrive'] }), days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Weekdays, 0 Sunday … 6 Saturday' }, date: S('One day, YYYY-MM-DD'), back: S('HH:MM the way back leaves'), toLat: N('Destination latitude, if known'), toLon: N('Destination longitude, if known'), trip: S('Change this saved trip instead (name or id)') }),
      annotations: RW,
      run: async (a, ctx) => {
        const was = await saved(ctx);
        const end = async (ref, lat, lon) => {
          if (lat != null) return { name: text(ref, 30), ...coords(lat, lon) };
          const p = spot(was, ref);
          if (p.lat != null && p.name) return p;
          const f = await ask(ctx, 'point', { place: p });
          return { name: text(p.name || f.name, 30), ...coords(f.lat, f.lon) };
        };
        const [to, from] = await Promise.all([a.to ? end(a.to, a.toLat, a.toLon) : null, a.from ? end(a.from) : null]);
        for (const k of ['time', 'back']) if (a[k] && !isClock(a[k])) fail(`${k} is HH:MM.`);
        if (a.date && !isDay(a.date)) fail('date is YYYY-MM-DD.');
        const days = a.days ? [...new Set(a.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : null;
        return transitEdit(ctx, v => {
          v.saved = listOf(v, 'saved');
          if (!a.trip && !to) fail('to is where the trip goes.');
          if (!a.trip && v.saved.length >= 20) fail('Orbit Transit keeps 20 trips; remove one first.');
          const s = a.trip ? tripRef(v, a.trip, true) || fail(`No saved trip "${a.trip}". Saved: ${v.saved.map(x => x.name).join('、') || 'none'}.`) : { id: rid('tr'), name: '', from: null, to, time: '', by: 'depart', days: [], date: '', back: '' };
          Object.assign(s, to ? { to } : {}, from ? { from } : {}, a.time != null ? { time: a.time } : {}, a.back != null ? { back: a.back } : {}, a.by ? { by: a.by } : {}, days ? { days, ...(days.length ? { date: '' } : {}) } : {}, a.date ? { date: a.date, days: [] } : {});
          s.name = text(a.name, 20) || s.name || s.to.name.slice(0, 20);
          if (!a.trip) v.saved.push(s);
          return { value: v, result: { [a.trip ? 'changed' : 'saved']: tripShown(s) } };
        });
      }
    },
    {
      name: 'transit_trip_remove',
      title: 'Transit: remove a saved trip',
      description: 'Remove a saved trip in Orbit Transit by its name or id (from transit_saved); its notices stop.',
      inputSchema: schema({ trip: S('Its name or id') }, ['trip']),
      annotations: DEL,
      run: (a, ctx) =>
        transitEdit(ctx, v => {
          const s = tripRef(v, a.trip, true) || fail(`No saved trip "${a.trip}".`);
          v.saved = v.saved.filter(x => x !== s);
          return { value: v, result: { removed: s.name } };
        })
    },
    {
      name: 'transit_stop_follow',
      title: 'Transit: follow a bus stop, or stop following',
      description: 'Keep a bus route’s stop in Orbit Transit’s 公車站牌, where its next buses show at a glance; with `remove: true`, take it off. `to` is where the person gets off, or the way it goes. `group` is a list’s name (常用, 上學); a new name makes a new one. Use for “追蹤 307 在板橋的站牌”.',
      inputSchema: schema({ route: S('Number or name'), stop: S('The stop’s name'), city: S('City or county'), to: S('Where they get off, or the end it goes toward'), group: S('Which list (default the first)'), remove: B('Stop following it') }, ['route', 'stop']),
      annotations: RW,
      run: async (a, ctx) => {
        const was = await saved(ctx);
        const found = a.remove ? null : await ask(ctx, 'busStop', { route: text(a.route, 30), stop: text(a.stop, 40), ...(a.to ? { to: text(a.to, 40) } : {}), ...(a.city ? { city: text(a.city, 20) } : nearOf(was)) });
        return transitEdit(ctx, v => {
          v.groups = listOf(v, 'groups');
          if (a.remove) {
            const hit = i => same(i.route, a.route) && String(i.stop || '').replace(/台/g, '臺').includes(String(a.stop).replace(/台/g, '臺'));
            const gone = v.groups.flatMap(g => (g.items || []).filter(hit));
            if (!gone.length) fail(`${a.route} at "${a.stop}" isn’t followed. Call transit_saved.`);
            for (const g of v.groups) g.items = (g.items || []).filter(i => !hit(i));
            return { value: v, result: { removed: gone.map(i => [i.route, i.stop].join(' · ')) } };
          }
          let g = a.group ? v.groups.find(x => same(x.name, a.group)) : v.groups[0];
          if (!g) {
            if (v.groups.length >= 12) fail('Orbit Transit keeps 12 lists; use one of them.');
            v.groups.push((g = { id: rid('g'), name: text(a.group, 16) || '常用', items: [] }));
          }
          g.items = Array.isArray(g.items) ? g.items : [];
          if (g.items.some(i => i.routeUID === found.routeUID && i.stopUID === found.stopUID && i.dir === found.dir)) fail(`${found.route} at ${found.stop} is already in ${g.name}.`);
          if (g.items.length >= 16) fail(`${g.name} is full (16 stops); use another list.`);
          g.items.push(found);
          return { value: v, result: { followed: [found.route, found.stop, found.headsign].filter(Boolean).join(' · '), group: g.name } };
        });
      }
    },
    {
      name: 'transit_prefs_set',
      title: 'Transit: travel settings',
      description: 'Change how Orbit Transit plans: which modes it may use (bus, tra 台鐵, hsr 高鐵, metro 捷運, bike YouBike), the TPASS the person has (by its area: 基北北桃, 桃竹竹苗, 中彰投苗…; none for none), and which maps app opens. Only what’s given changes. Use for “不要騎 YouBike”, “我有基北北桃的 TPASS”.',
      inputSchema: schema({ bus: B('Buses'), tra: B('台鐵'), hsr: B('高鐵'), metro: B('捷運'), bike: B('YouBike'), ebike: B('Prefer electric YouBikes'), tpass: S('The TPASS’s area, or none'), maps: S('Which maps app', { enum: ['google', 'apple'] }) }),
      annotations: RW,
      run: async (a, ctx) => {
        let pass = null;
        if (a.tpass != null) {
          const none = /^(none|no|沒有|無|false)?$/i.test(String(a.tpass).trim());
          const { passes } = none ? { passes: [] } : await ask(ctx, 'passes', {});
          pass = none ? '' : (passes.find(p => p.id === a.tpass || p.name.includes(String(a.tpass).replace(/\s*(TPASS|月票|通勤).*$/i, ''))) || fail(`No TPASS "${a.tpass}". One of: ${passes.map(p => `${p.name} ${p.price} 元`).join('、')}.`)).id;
        }
        return transitEdit(ctx, v => {
          const prefs = (v.prefs = obj(v.prefs));
          prefs.modes = obj(prefs.modes);
          for (const k of MODES) if (typeof a[k] === 'boolean') prefs.modes[k] = a[k];
          if (MODES.every(k => prefs.modes[k] === false)) fail('At least one way of moving has to stay on.');
          if (typeof a.ebike === 'boolean') prefs.ebike = a.ebike;
          if (pass != null) prefs.tpass = pass;
          if (a.maps) prefs.maps = a.maps === 'apple' ? 'apple' : 'google';
          return { value: v, result: { prefs } };
        });
      }
    }
  ];
}
