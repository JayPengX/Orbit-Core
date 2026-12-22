// Where the family lives: the one place the owner's own domain is set.
//   https://orbit.<DOMAIN>/<slug>/  every Orbit app, by its short name
//                              (kit/brand.mjs; one origin, so the Pass's
//                              sign-in is shared)
//   https://<DOMAIN>/          Jay's own homepage, and /showcase/
//   https://api.<DOMAIN>       the proxy (orbit-workers-proxy)
//   https://mcp.<DOMAIN>       the AI apps' door (the proxy; 開發版's at mcp-dev.<DOMAIN>, wrangler.mcp-dev.toml)
//   https://mail.<DOMAIN>      Jay's mailbox (site/mail/: hello@ and jay@, and the apps' 聯絡 Orbit)
//   hello@<DOMAIN>             the family's address for people (inbox.js); privacy@ is answered by code
// deploy.yml attaches the hostnames to their Workers; api.<DOMAIN> is the
// proxy's address off the domain (a local preview, the Workers themselves);
// its workers.dev address is off (wrangler.toml workers_dev = false).
export const DOMAIN = 'jaypengx.com';

export const WORKERS_DEV = 'https://api.jaypengx.com';
// The address people add for the AI apps' door, kept when it went live (Jay 12-18: "無縫接入正式版"):
// 開發版's server answered it first (dev-mcp-worker.js), the proxy since.
export const MCP = `https://mcp.${DOMAIN}`;

// The addresses for a domain, as seen from a page on `host`.
export function homes(domain, host) {
  const d = String(domain || '').trim().toLowerCase();
  if (!d) throw new Error('no domain');
  const h = String(host || '').toLowerCase();
  // On the domain: the apps' host, or the bare domain (the showcase loads the kit too).
  // (And the owner's panel's own host, admin.<domain>, and the mailbox's, mail.<domain>: deploy/cf-site.mjs.)
  const on = h === `orbit.${d}` || h === d || h === `admin.${d}` || h === `mail.${d}`;
  return {
    domain: d,
    // Where the apps live now: the address shared, put in a QR code or a notice.
    site: `https://orbit.${d}`,
    // Jay's own homepage (the showcase is its /showcase/).
    home: `https://${d}`,
    // The owner's panel, on a host of its own (Jay 12-01).
    admin: `https://admin.${d}`,
    // Jay's mailbox (Jay 12-07), and the address people write to.
    mail: `https://mail.${d}`,
    hello: `hello@${d}`,
    // The pages allowed to call the Workers (http.js).
    origins: [`https://orbit.${d}`, `https://${d}`, `https://admin.${d}`, `https://mail.${d}`],
    // The proxy, as this page should reach it: from a page on the domain, at
    // the page's own address under /api (a Cloudflare route to the proxy: no
    // second connection, no CORS preflight; api.<domain> still answers);
    // api.<domain> from anywhere else (a local preview, the Workers themselves).
    api: on ? `https://${h}/api` : WORKERS_DEV,
    // This page is on the domain.
    on,
    // A URL on the proxy, either address.
    isApi: url => {
      try {
        const u = new URL(url, globalThis.location?.href);
        const h = u.hostname;
        return h.endsWith('.workers.dev') || h === `api.${d}` || ((h === `orbit.${d}` || h === d || h === `admin.${d}` || h === `mail.${d}`) && u.pathname.startsWith('/api/'));
      } catch {
        return false;
      }
    }
  };
}

const here = homes(DOMAIN, globalThis.location?.hostname);
export const SITE = here.site;
export const HOME = here.home;
export const ADMIN = here.admin;
export const HELLO = here.hello;
export const ORIGINS = here.origins;
export const API = here.api;
export const onDomain = here.on;
export const isApi = here.isApi;
