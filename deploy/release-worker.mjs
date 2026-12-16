// Only release manifests enter this Worker. GitHub never receives a Pass,
// cookie or user-selected URL. Check the published branch in each repo.
export async function available(manifest, request = fetch) {
  const { branch, commits } = manifest;
  if (branch !== 'demo/orbit-adaptive' || Object.keys(commits || {}).length !== 11) return false;
  for (const name of Object.keys(commits)) if (!/^Orbit-[A-Za-z]+$/.test(name)) return false;
  const checks = await Promise.all(Object.keys(commits).map(async repo => {
    const response = await request('https://api.github.com/repos/JayPengX/' + repo + '/compare/main...' + encodeURIComponent(branch) + '?per_page=1', {
      headers: { 'User-Agent': 'Orbit-Development', Accept: 'application/vnd.github+json' },
      cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 1800, '404': 300, '500-599': 0 } }
    });
    if (response.status === 404 || response.status === 410) return false;
    if (!response.ok) return true; // CI verified the published snapshot. Retry on next check.
    const data = await response.json();
    return data.ahead_by > 0;
  }).map(check => check.catch(() => true)));
  return checks.every(Boolean);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/__dev/') && !url.pathname.startsWith('/__dev/b/adaptive/') && request.mode === 'navigate') {
      url.pathname = '/app/';
      return Response.redirect(url.href, 302);
    }
    const response = await env.ASSETS.fetch(request);
    if (!response.ok || !new URL(request.url).pathname.endsWith('/release.json')) return response;
    try {
      const info = await response.json();
      const active = await available(info);
      return Response.json({ ...info, active }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
      return new Response('Build status unavailable', { status: 503 });
    }
  }
};
