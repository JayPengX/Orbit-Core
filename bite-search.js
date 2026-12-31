// ---- bite-search.js: finding a place to start from, for Bite (jaypengx.com/bite, 今天吃什麼) ----
//
//   POST /bite/search   { q, s } → { items: [{ id, n, a, at?, k }] }, best first; k: rail, big (a landmark) or place
//                       { id, s } → { at }: where a place found without its position is
//
// Transit's own search (transit.js placeSearch: Google's suggestions and Text Search,
// ranked by how well a name answers the words). `s`: the search's session, Google's too.
// In the body: Workers Logs keep addresses. Where the person is isn't asked, sent or known.
//
// Public, so it has a share of its own (CAPS.biteSearch) inside Google's free amounts:
// whoever asks, what is left of those stays Transit's.

import { bodyText, json } from './http.js';
import { minuteLeft } from './orbit-token.js';
import { googleKey, LANDMARK, placeOf, placeSearch, spendNow } from './transit.js';

const STATION = new Set(['train_station', 'subway_station', 'light_rail_station', 'transit_station']);
/** An address without its 里, as a person says it: 信義路五段No. 7號 is 信義路五段7號. */
const short = s => String(s || '').replace(/([區鄉鎮市])[^\s區鄉鎮路街段巷道里]{1,4}里(?=\S)/, '$1').replace(/No\. ?(?=\d+號)/, '').replace('號號', '號').slice(0, 80);

export async function handleBiteSearch(request, env, headers, { limited = () => false, ctx = null, fetchFn = fetch, cache = globalThis.caches?.default, now = Date.now() } = {}) {
  const say = (body, status = 200, more = {}) => json(body, status, { ...headers, 'Cache-Control': 'no-store', ...more });
  if (limited()) return say({ code: 'RATE_LIMITED' }, 429, { 'Retry-After': String(minuteLeft()) });
  let b = null;
  try {
    b = JSON.parse(await bodyText(request, 2000));
  } catch {}
  const text = v => (typeof v === 'string' ? v.trim() : '');
  const q = text(b?.q), id = text(b?.id);
  if (!(id || (q.length >= 2 && q.length <= 60))) return say({ code: 'BAD_SEARCH' }, 400);
  if (!googleKey(env)) return say({ code: 'NO_KEY' }, 503);
  if (!(await spendNow(env, 'biteSearch', now))) return say({ code: 'CAP_REACHED' }, 429);
  const deps = { fetchFn, ctx, now, cache, by: 'bite' }, session = text(b.s);
  if (id) {
    const [place, status] = await placeOf(env, new URLSearchParams({ id, s: session }), deps);
    return status === 200 ? say({ at: [place.lat, place.lon] }) : say({ code: place.code }, status);
  }
  const { items } = await placeSearch(env, new URLSearchParams({ q, s: session }), deps);
  return say({ items: items.map(i => ({ id: i.id, n: i.name.slice(0, 60), a: short(i.sub), ...(i.lat != null ? { at: [i.lat, i.lon] } : {}), k: (i.types || []).some(t => STATION.has(t)) ? 'rail' : (i.types || []).some(t => LANDMARK.has(t)) ? 'big' : 'place' })) });
}
