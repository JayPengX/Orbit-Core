// What the shared 開發版 builds (Jay 12-26: "留一台共用"; development.yml): the branch asked for by hand,
// or, on a push to main, the one on it now while it's still open (main's fixes carried in), else
// nothing. Writes branch, name_zh, name_en and core (the ref Orbit-Core's servers deploy from:
// the branch where Orbit-Core has it, else main) to $GITHUB_OUTPUT, or skip=1.
//   node deploy/shared-dev.mjs '<branch>' '<name: 中文 / English>' <the published release.json's URL>
import { appendFileSync } from 'node:fs';

export const branchOk = b => typeof b === 'string' && b !== 'main' && /^[a-z0-9][a-z0-9.-]{0,60}(?:\/[a-z0-9][a-z0-9.-]{0,60})?$/.test(b);
// "Orbit 2 全新設計 / Orbit 2 redesign" → { zh, en }; one name → both; none → none.
export function nameOf(text) {
  const [zh = '', en = ''] = String(text || '').replace(/[\r\n]/g, ' ').split(' / ').map(t => t.trim().slice(0, 40));
  return zh ? { zh, en: en || zh } : null;
}
// Asked by hand (branch given) or a push to main (the published build, if still open).
export function plan(asked, askedName, published) {
  if (asked) {
    if (!branchOk(asked)) throw Error(`"${asked}" isn't a branch name Orbit takes (a-z 0-9 . - and one /)`);
    return { branch: asked, name: nameOf(askedName) };
  }
  if (published?.active === true && branchOk(published.git)) return { branch: published.git, name: published.name?.zh ? published.name : null };
  return null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [asked, askedName, url] = process.argv.slice(2);
  const out = line => appendFileSync(process.env.GITHUB_OUTPUT || '/dev/stdout', line + '\n');
  let published = null;
  if (!asked) {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
    if (res.ok) published = await res.json();
    else if (res.status !== 404) throw Error(`release.json ${res.status}`);
  }
  const p = plan(asked, askedName, published);
  if (!p) { console.log('Nothing on the shared 開發版 to rebuild.'); out('skip=1'); process.exit(0); }
  const core = await fetch(`https://api.github.com/repos/JayPengX/Orbit-Core/branches/${p.branch}`, { headers: { 'User-Agent': 'Orbit-Development' } });
  out(`branch=${p.branch}`);
  out(`name_zh=${p.name?.zh || ''}`);
  out(`name_en=${p.name?.en || ''}`);
  out(`core=${core.ok ? p.branch : 'main'}`);
  console.log(`${p.branch} (${p.name ? p.name.zh + ' / ' + p.name.en : 'no name'}); Orbit-Core's servers from ${core.ok ? p.branch : 'main'}`);
}
