// What a person sees who opens the AI apps' address in a browser (GET mcp.<DOMAIN>, mcp.js): what
// connecting does, the address, how to add it, and what to ask, app by app: the guide's own
// questions (mcp/guide.js), so the page says what the door can do today. No script but 複製.
import { GUIDE, APP_ALIAS } from './guide.js';
import { SITE, HOME } from '../kit/domain.mjs';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ID = Object.fromEntries(Object.entries(APP_ALIAS).map(([id, slug]) => [slug, id]));
const icon = slug => (slug === 'apply' ? `${HOME}/apply/favicon.svg` : `${SITE}/Orbit-Core/brand/${ID[slug] || slug}.svg`);
// (A question in both languages on the AI's own list: here the Chinese, one a line.)
const zhOf = q => q.split(/(?<=[。？！])\s+(?=[A-Z][a-z' ])/)[0].trim();

const CSS = `
:root{color-scheme:light dark;--bg:#f2f2f7;--card:#fff;--ink:#111318;--soft:#5b5f6a;--line:rgb(60 60 67/.14);--tint:#5e5ce6}
@media(prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--ink:#f5f5f7;--soft:#a1a1aa;--line:rgb(235 235 245/.14);--tint:#8e8cff}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 -apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;-webkit-text-size-adjust:100%}
main{max-width:920px;margin:0 auto;padding:max(28px,env(safe-area-inset-top)) 16px 48px}
header{display:flex;gap:14px;align-items:center;margin-bottom:8px}header img{width:56px;height:56px}
h1{font-size:28px;line-height:1.2;margin:0}h2{font-size:20px;margin:32px 4px 10px}p{margin:0}.soft{color:var(--soft)}
.card{background:var(--card);border-radius:20px;padding:16px 18px}
.addr{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-top:14px}.addr code{font:600 16px/1.4 ui-monospace,Menlo,monospace;overflow-wrap:anywhere}
button{font:600 15px/1 inherit;font-family:inherit;border:0;border-radius:999px;min-height:44px;padding:0 18px;background:var(--tint);color:#fff;cursor:pointer;white-space:nowrap}
@media(prefers-color-scheme:dark){button{color:#111318}}
ol{margin:0;padding-left:22px}ol li{padding:3px 0}
.apps{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,272px),1fr))}
.app h3{display:flex;gap:10px;align-items:center;font-size:17px;margin:0 0 6px}.app img{width:32px;height:32px}.app ul{list-style:none;margin:0;padding:0}.app li{padding:8px 0;border-top:1px solid var(--line);font-size:15px;line-height:1.45}.app li:first-child{border:0}
footer{margin-top:28px;font-size:14px;color:var(--soft)}a{color:var(--tint)}`;

export function doorPage(address) {
  const apps = Object.entries(GUIDE)
    .map(([slug, g]) => `<section class="card app"><h3><img src="${icon(slug)}" alt="" width="32" height="32">${esc(g.name)}</h3><ul>${g.ask.slice(0, 4).map(([q]) => `<li>${esc(zhOf(q))}</li>`).join('')}</ul></section>`)
    .join('');
  const html = `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Orbit · 接到 AI 助理</title><meta name="description" content="把 Orbit 接到 Claude 或其他 AI App：問比賽、公車、天氣、法律、股票，也能幫你記帳、加作業。"><link rel="icon" href="${SITE}/Orbit-Core/brand/pass.svg" type="image/svg+xml"><style>${CSS}</style></head><body><main>
<header><img src="${SITE}/Orbit-Core/brand/pass.svg" alt=""><h1>把 Orbit 接到你的 AI</h1></header>
<p class="soft">接上後，用平常講話的方式問就好：AI 直接用 Orbit 的即時資料回答，也能幫你記帳、加作業、存行程。</p>
<div class="card addr"><code id="a">${esc(address)}</code><button type="button" id="c">複製</button></div>
<h2>怎麼接</h2>
<ol class="card" style="padding-left:38px"><li>在 Claude 或其他支援 MCP 的 AI App，打開連接器設定，新增自訂連接器。</li><li>貼上上面的網址。</li><li>用 Orbit Pass 登入，確認 App 名稱和網址，按「允許」。</li></ol>
<h2>可以問什麼</h2>
<div class="card" style="margin-bottom:12px">「我今天有什麼事？」課表、天氣、比賽、要繳的錢，一次回答。</div>
<div class="apps">${apps}</div>
<footer>只接你信任的 App，讀走的資料由它保管。每次修改都能復原；要中斷，在那個 App 移除，或在 Orbit Pass 選「登出其他所有裝置」。證券是模擬資金，不會真的下單。<br>Works in English too: ask in either language. <a href="${SITE}/">Orbit</a></footer>
</main><script>document.getElementById('c').onclick=async e=>{try{await navigator.clipboard.writeText(document.getElementById('a').textContent);e.target.textContent='已複製'}catch{}}</script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'Content-Security-Policy': `default-src 'none'; img-src ${SITE} ${HOME}; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', Vary: 'Accept' } });
}
