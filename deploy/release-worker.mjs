// Only release manifests enter this Worker. GitHub never receives a Pass,
// cookie or user-selected URL. The round on trial stays on while any repo's
// branch of its name (release.json `git`, the branch deployed by hand; a round from before
// 12-21 has none: `development`) is still ahead of main; once every one is merged or
// gone it retires and phones on it go back to Stable.
export async function available(manifest, request = fetch) {
  const { branch, commits, git = 'development' } = manifest;
  if (branch !== 'development' || Object.keys(commits || {}).length !== 11) return false;
  if (typeof git !== 'string' || git === 'main' || !/^[a-z0-9][a-z0-9.-]{0,60}(?:\/[a-z0-9][a-z0-9.-]{0,60})?$/.test(git)) return false;
  for (const name of Object.keys(commits)) if (!/^Orbit-[A-Za-z]+$/.test(name)) return false;
  const checks = await Promise.all(Object.keys(commits).map(async repo => {
    const response = await request('https://api.github.com/repos/JayPengX/' + repo + '/compare/main...' + git + '?per_page=1', {
      headers: { 'User-Agent': 'Orbit-Development', Accept: 'application/vnd.github+json' },
      cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 1800, '404': 300, '500-599': 0 } }
    });
    if (response.status === 404 || response.status === 410) return false;
    if (!response.ok) return true; // CI verified the published snapshot. Retry on next check.
    const data = await response.json();
    return data.ahead_by > 0;
  }).map(check => check.catch(() => true)));
  return checks.some(Boolean);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/__dev/') && !url.pathname.startsWith('/__dev/b/development/') && request.mode === 'navigate') {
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
