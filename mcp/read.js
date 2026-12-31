// ---- What the AI apps' door reads besides the person's own data (mcp.js), in one place: the live
// proxy (worker.js) and the trial server (dev-mcp-worker.js) take the same readers from here.
//
//   ask       an app's own code, asked (its ask.mjs on orbit-ask-<slug>, deploy/ask-worker.mjs):
//             binding ASK_<SLUG>. Only the question goes, never the account.
//   siteJson, siteText   one of the apps' published files, through its Worker (a route on our own
//             zone can't be fetched from a Worker)
import { tokenSecret, signToken } from '../orbit-token.js';
import { readGround } from '../law-ground.js';
import { townships } from '../weather.js';
import { SITE, HOME } from '../kit/domain.mjs';

const siteFile = async (env, path) => {
  const home = path.startsWith('apply/');
  const url = `${home ? HOME : SITE}/${path}`;
  const via = home ? env.HOME_SITE : { words: env.WORDS_SITE }[path.split('/')[0]];
  const init = { cf: { cacheTtl: 3600, cacheEverything: true }, signal: AbortSignal.timeout(8000) };
  const res = await (via ? via.fetch(url, init) : fetch(url, init)).catch(() => null);
  return res?.ok ? res : null;
};

const BUSY = '這個來源現在讀不到，過一會再試一次。(This source can’t be read just now; try again in a minute.)';
// `who`: whose asks a minute these are, a hash made for this alone (the proxy counts them apart).
export async function askApp(env, slug, app, question, args, who) {
  const to = env[`ASK_${slug.toUpperCase()}`];
  if (!to) throw new Error(`Orbit ${slug} can’t be asked on this server.`);
  const token = await signToken(await tokenSecret(env), { k: 'ses', s: `mcp:${who}`, a: app, d: 'worker', g: 0, e: Date.now() + 10 * 60_000 });
  const res = await to.fetch(`https://ask/${question}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Ask': token }, body: JSON.stringify(args || {}) }).catch(() => null);
  const out = await res?.json().catch(() => null);
  if (out?.ok) return out.data;
  // (A sentence made for the person is said as it is; a fault is not theirs to read.)
  throw new Error(out?.say ? out.error : BUSY);
}

export const doorReads = {
  ask: askApp,
  weatherTowns: () => townships(),
  lawData: (env, path) => readGround(path),
  siteJson: async (env, path) => (await siteFile(env, path))?.json() ?? null,
  siteText: async (env, path) => (await siteFile(env, path))?.text() ?? null,
  // (A picture for an AI that can look: a 考古題's figure.)
  siteFile64: async (env, path) => {
    const u8 = new Uint8Array((await (await siteFile(env, path))?.arrayBuffer()) ?? 0);
    let b = '';
    for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return b ? btoa(b) : null;
  }
};
