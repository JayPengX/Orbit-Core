// The AI apps' door: what every app's tools share (mcp/<app>.js; put together in mcp-apps.js).
// Small checks, a tool's schema and hints, and `toolkit(h)`: an app's data read, shown and changed
// the way that app itself changes it, and the public data the apps read.
export const TPE = 8 * 3_600_000;
export const DAY = 86_400_000;
export const dayOf = t => new Date(t + TPE).toISOString().slice(0, 10);
export const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
export const isClock = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const rid = (p, n = 8) => p + Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');
export const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
export const fail = message => {
  throw new Error(message);
};
// A JSON Schema object (every property optional unless named in `req`).
export const schema = (props, req = []) => ({ type: 'object', properties: props, ...(req.length ? { required: req } : {}), additionalProperties: false });
export const S = (description, extra = {}) => ({ type: 'string', description, ...extra });
export const N = (description, extra = {}) => ({ type: 'number', description, ...extra });
export const B = description => ({ type: 'boolean', description });
export const L = (description, items = {}) => ({ type: 'array', items: { type: 'string', ...items }, description });
export const RO = { readOnlyHint: true };
export const RW = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
export const DEL = { readOnlyHint: false, destructiveHint: true, idempotentHint: true };
// (A phone that already has a change keeps it through an older copy put back, so the undo named first is the opposite tool.)
export const UNDO = 'To undo, use the opposite tool (remove, cancel, or change it back); orbit_history and orbit_restore put back the stored copy.';
export const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
// A Taiwan day as a person says it, or as a date.
export const dayArg = (d, now) => {
  const s = String(d ?? '').trim().toLowerCase();
  const off = { '': 0, today: 0, 今天: 0, tonight: 0, 今晚: 0, tomorrow: 1, 明天: 1, yesterday: -1, 昨天: -1, 後天: 2 }[s];
  return off !== undefined ? dayOf(now + off * DAY) : isDay(s) ? s : fail('A date is YYYY-MM-DD (Taiwan), or today / tomorrow / yesterday.');
};
// An app's own code, asked (mcp/read.js). The proxy counts these asks by a name made for this alone.
export const askFor = async (ctx, slug, app, question, args) => {
  if (!ctx.deps.ask) fail('This can’t be read on this server.');
  const who = ctx.docId ? (await ctx.deps.sha256Hex(`mcp-ask:${ctx.docId}`)).slice(0, 24) : 'none';
  return ctx.deps.ask(ctx.env, slug, app, question, args, who);
};
export const coords = (lat, lon) => {
  const la = Number(lat);
  const lo = Number(lon);
  if (!(la >= 20 && la <= 27 && lo >= 116 && lo <= 124)) fail('lat/lon must be a place in Taiwan (lat 20–27, lon 116–124).');
  return { lat: Math.round(la * 1e6) / 1e6, lon: Math.round(lo * 1e6) / 1e6 };
};

export function toolkit(h) {
  const { readApp, writeApp, pack, formatOf } = h;
  // The app's data as it is now; null when it has none yet.
  async function current(ctx, app) {
    const r = await readApp(ctx, app);
    if (r.doc.exists && r.text == null) fail('This app’s data is locked under a vault this account no longer has.');
    return r;
  }
  // Public data the apps read (worker.js / dev-mcp-worker.js deps: the data proxy, the family's data, the
  // apps' own published files), read the same way; null when it can't be read (or isn't offered here).
  const pub = (ctx, kind, ...args) => (ctx.deps[kind] ? Promise.resolve(ctx.deps[kind](ctx.env, ...args)).catch(() => null) : Promise.resolve(null));
  // Kept in this isolate a while (a dictionary, a list of names): the read made once, never a failure kept.
  const memo = new Map();
  const kept = (key, ms, make) => {
    const m = memo.get(key);
    if (m && Date.now() - m.at < ms) return m.p;
    const p = Promise.resolve()
      .then(make)
      .catch(() => null)
      .then(v => (v == null && memo.get(key)?.p === p && memo.delete(key), v));
    memo.set(key, { at: Date.now(), p });
    return p;
  };
  async function view(ctx, app, fn) {
    const { doc, value } = await current(ctx, app);
    if (!doc.exists || value == null) return { note: `Nothing saved in ${h.appName(app)} yet.` };
    return fn(value, ctx.deps.now());
  }
  // Read, change in the app's own way (fn returns { value, result }), sealed back in its own packed form.
  async function edit(ctx, app, fn) {
    const { doc, text: was, value } = await current(ctx, app);
    if (!doc.exists || value == null || typeof value !== 'object') fail(`${h.appName(app)} has nothing saved on this Pass yet: open it once on a phone first.`);
    const format = formatOf(was);
    if (!format) fail('This app keeps its data in a form that can’t be changed here.');
    const out = await fn(structuredClone(value), ctx.deps.now());
    const savedVersion = await writeApp(ctx, app, doc, await pack(format, out.value));
    return { ...out.result, savedVersion, note: `Saved. ${h.appName(app)} shows it the next time it reads the Pass (at once when opened). ${UNDO}` };
  }
  // What orbit_search looks through, an app at a time: (q, ctx) → [{ kind, name, about, open: { tool, args } }].
  const finders = new Map();
  const finder = (app, fn) => finders.set(app, fn);
  return { finder, finders, appName: h.appName, readApp, writeApp, pack, formatOf, current, pub, kept, view, edit };
}
