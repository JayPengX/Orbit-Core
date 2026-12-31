// ---- bite-photo.js: a shop's own photo, for Bite (jaypengx.com/bite, 今天吃什麼) ----
//
//   POST /bite/photo   { id, n, at: [lat, lng] } → the picture, `X-Photo-By` its author
//
// Asked when a person stops at a shop (one flicked past isn't). `id`: the shop's number on Google Maps
// (its CID, base 36), `n` its name, `at` the shop's own place, never the
// person's. In the body: Workers Logs keep addresses.
//
// Google bills a photo (Place Details Photos: 1,000 free a month): CAPS.bitePhotos,
// counted in D1 before the ask (transit.js spendNow), so it stops there exactly.
// Finding the shop (Text Search, ids only) is free at any number; its photos'
// names (Place Details, ids only) too, asked inside the same count all the same.
//
// A place id holds the shop's number, so the photo is that shop's or none.
// Nothing is kept: Google lets neither a photo nor its name be.

import { bodyText, json } from './http.js';
import { minuteLeft } from './orbit-token.js';
import { googleKey, spendNow, PLACES, TEXT_SEARCH, usage, CAPS } from './transit.js';

const WIDTH = 800;
const timeout = ms => AbortSignal.timeout(ms);

/** The CID inside a place id ("ChIJ…"): two 64-bit numbers, the second one it. '' when it's of another kind. */
export function cidOf(placeId) {
  if (!/^ChIJ[\w-]{23}$/.test(String(placeId || ''))) return '';
  const raw = atob(placeId.replace(/-/g, '+').replace(/_/g, '/') + '=');
  if (raw.charCodeAt(11) !== 0x11) return '';
  let n = 0n;
  for (let i = 19; i >= 12; i--) n = n * 256n + BigInt(raw.charCodeAt(i));
  return n.toString(36);
}

export function askOf(b) {
  const [lat, lng] = Array.isArray(b?.at) ? b.at : [];
  const n = typeof b?.n === 'string' ? b.n.trim() : '';
  if (!/^[1-9a-z][0-9a-z]{0,12}$/.test(typeof b?.id === 'string' ? b.id : '') || !n || n.length > 100) return null;
  if (!(lat > 20 && lat < 27 && lng > 117 && lng < 123)) return null;
  return { id: b.id, n, lat, lng };
}

export async function handleBitePhoto(request, env, headers, { limited = () => false, fetchFn = fetch, now = Date.now() } = {}) {
  const no = (code, status, more = {}) => json({ code }, status, { ...headers, 'Cache-Control': 'no-store', ...more });
  if (limited()) return no('RATE_LIMITED', 429, { 'Retry-After': String(minuteLeft()) });
  let ask = null;
  try {
    ask = askOf(JSON.parse(await bodyText(request, 2000)));
  } catch {}
  if (!ask) return no('BAD_SHOP', 400);
  const key = googleKey(env);
  if (!key) return no('NO_KEY', 503);
  if ((await usage(env, now)).bitePhotos >= CAPS.bitePhotos) return no('CAP_REACHED', 429);
  const google = (url, mask, init = {}) => fetchFn(url, { ...init, headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, ...(mask ? { 'X-Goog-FieldMask': mask } : {}) }, signal: timeout(8000) }).catch(() => null);
  const read = async r => (r?.ok ? await r.json().catch(() => null) : null);

  const circle = { center: { latitude: ask.lat, longitude: ask.lng }, radius: 300 };
  const found = await read(await google(TEXT_SEARCH, 'places.id', { method: 'POST', body: JSON.stringify({ textQuery: ask.n, languageCode: 'zh-TW', regionCode: 'tw', locationBias: { circle } }) }));
  if (!found) return no('PHOTO_FAILED', 502);
  const place = (found.places || []).map(p => p?.id).find(id => cidOf(id) === ask.id);
  if (!place) return no('NO_PHOTO', 404);

  if (!(await spendNow(env, 'bitePhotos', now))) return no('CAP_REACHED', 429);
  const shop = await read(await google(`${PLACES}places/${place}?languageCode=zh-TW`, 'photos'));
  if (!shop) return no('PHOTO_FAILED', 502);
  const photo = shop.photos?.[0];
  if (!photo || !/^places\/[\w-]+\/photos\/[\w-]+$/.test(photo.name)) return no('NO_PHOTO', 404);
  const media = await read(await google(`${PLACES}${photo.name}/media?maxWidthPx=${WIDTH}&skipHttpRedirect=true`));
  if (!/^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//.test(media?.photoUri || '')) return no('PHOTO_FAILED', 502);
  // (Without the key: the picture's own address asks for none.)
  const pic = await fetchFn(media.photoUri, { signal: timeout(8000) }).catch(() => null);
  const type = pic?.headers.get('Content-Type') || '';
  if (!pic?.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return no('PHOTO_FAILED', 502);
  const by = photo.authorAttributions?.[0];
  return new Response(pic.body, {
    status: 200,
    headers: { ...headers, 'Content-Type': type, 'Cache-Control': 'private, no-store', ...(by?.displayName ? { 'X-Photo-By': encodeURIComponent(JSON.stringify([String(by.displayName).slice(0, 80), String(by.uri || '').slice(0, 300)])) } : {}) }
  });
}
