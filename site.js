// orbit-site: the family's hosts on its own domain (kit/domain.mjs DOMAIN),
// as Workers custom domains (deploy.yml attaches them: Cloudflare keeps their
// DNS records and certificates). What a page is served is never read here:
// each repo publishes its site to Cloudflare itself (deploy/cf-site.mjs), on
// routes, which win over a custom domain on the same host:
//   orbit.<DOMAIN>     every app at its short name (orbit-<slug>), the
//                      family page, the kit and the rest (orbit-core)
//   <DOMAIN>           Jay's homepage and /showcase/ (orbit-home), the kit
// Whatever reaches this Worker (no route claims it, which shouldn't happen)
// is not found.

export async function site(request) {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('', { status: 405, headers: { Allow: 'GET, HEAD' } });
  return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
}

export default { fetch: request => site(request) };
