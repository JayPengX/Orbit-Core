// 大學選系's icon in the admin panel was a broken picture (Jay 2026-12-10): the panel is on
// admin.<domain> and asked /apply/favicon.svg of its own host; the icon is on the homepage, where
// the showcase's deploy puts Apply-116's built pages (docs/) at /apply/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { SIDE_APPS } from '../kit/brand.mjs';
import { homes, DOMAIN } from '../kit/domain.mjs';

test("a side tool's icon is at its full address on the homepage, wherever the page asking is", () => {
  const home = homes(DOMAIN, `admin.${DOMAIN}`).home;
  for (const [id, a] of Object.entries(SIDE_APPS)) {
    const url = new URL(a.icon, `https://admin.${DOMAIN}/`);
    assert.equal(url.origin, home, `${id}: on the homepage, not the panel's host`);
    assert.match(url.pathname, /^\/apply\//);
  }
  const apply = new URL(SIDE_APPS.apply.icon).pathname.replace(/^\/apply\//, '');
  const built = new URL(`../../Apply-116/docs/${apply}`, import.meta.url);
  if (existsSync(new URL('../../Apply-116/docs/', import.meta.url))) assert.ok(existsSync(built), `Apply-116 publishes docs/${apply}`);
});
