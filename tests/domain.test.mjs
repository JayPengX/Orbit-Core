import test from 'node:test';
import assert from 'node:assert/strict';
import { homes, WORKERS_DEV, TRIAL_ROOT } from '../kit/domain.mjs';
import { BUILDS } from '../kit/brand.mjs';
import { isAllowedOrigin } from '../http.js';

test('domain: one is always set; the old GitHub Pages address may not call', () => {
  assert.throws(() => homes('', 'orbit.example.tw'));
  assert.ok(!isAllowedOrigin('https://jaypengx.github.io'));
  assert.ok(isAllowedOrigin('https://orbit.jaypengx.com'));
});

test('domain: a page on it reaches the proxy at its own /api; anywhere else, api.<domain>', () => {
  const on = homes('Example.TW', 'orbit.example.tw');
  assert.ok(on.on);
  assert.equal(on.api, 'https://orbit.example.tw/api');
  assert.equal(homes('example.tw', 'example.tw').api, 'https://example.tw/api', 'the showcase reaches it at its own address too');
  assert.ok(on.isApi('https://orbit.example.tw/api/eco'));
  assert.ok(!on.isApi('https://orbit.example.tw/law/'));
  assert.equal(on.site, 'https://orbit.example.tw');
  assert.equal(on.home, 'https://example.tw');
  // (And the owner's panel's own host, Jay 12-01.)
  assert.deepEqual(on.origins, ['https://orbit.example.tw', 'https://example.tw', 'https://admin.example.tw', 'https://mail.example.tw']);
  assert.equal(homes('example.tw', 'mail.example.tw').api, 'https://mail.example.tw/api');
  assert.equal(homes('example.tw', 'admin.example.tw').api, 'https://admin.example.tw/api');
  assert.ok(homes('example.tw', 'example.tw').on, 'the bare domain (the showcase)');
  assert.ok(!homes('example.tw', 'other.example.tw').on, 'another subdomain is not the family');
  assert.ok(on.isApi('https://api.example.tw/law-chat'));
  assert.ok(on.isApi('https://orbit-workers-proxy.example.workers.dev/eco'));
  assert.ok(!on.isApi('https://example.tw/Orbit-Law/'));
  const old = homes('example.tw', 'jaypengx.github.io');
  assert.equal(old.api, WORKERS_DEV);
  assert.equal(old.site, 'https://orbit.example.tw');
  assert.equal(homes('example.tw', undefined).api, WORKERS_DEV, 'the Workers themselves');
  assert.ok(!homes('example.tw', 'api.example.tw.evil.com').on);
});

test("domain: 開發版's pages reach their own proxy at /__dev/api (orbit-api-dev), on the apps' host only; every other page, the proxy", () => {
  assert.equal(BUILDS.development, TRIAL_ROOT, 'the round on trial');
  const trial = homes('example.tw', 'orbit.example.tw', `${TRIAL_ROOT}/money/`);
  assert.equal(trial.api, 'https://orbit.example.tw/__dev/api');
  assert.equal(homes('example.tw', 'orbit.example.tw', `${TRIAL_ROOT}/app/`).api, 'https://orbit.example.tw/__dev/api', "Orbit's window too");
  assert.equal(homes('example.tw', 'orbit.example.tw', '/money/').api, 'https://orbit.example.tw/api', '穩定版');
  assert.equal(homes('example.tw', 'orbit.example.tw', '/__dev/money/').api, 'https://orbit.example.tw/api', 'another build');
  assert.equal(homes('example.tw', 'orbit.example.tw', `${TRIAL_ROOT}x/money/`).api, 'https://orbit.example.tw/api');
  assert.equal(homes('example.tw', 'orbit.example.tw').api, 'https://orbit.example.tw/api', 'no path: the proxy');
  assert.equal(homes('example.tw', 'example.tw', `${TRIAL_ROOT}/x/`).api, 'https://example.tw/api', "its server's route is on the apps' host only");
  assert.equal(homes('example.tw', 'jaypengx.github.io', `${TRIAL_ROOT}/x/`).api, WORKERS_DEV);
  // Both addresses are the proxy's, from any page (the network watch, the AI routes' patience).
  for (const on of [trial, homes('example.tw', 'orbit.example.tw', '/money/')]) {
    assert.ok(on.isApi('https://orbit.example.tw/__dev/api/law-chat'));
    assert.ok(on.isApi('https://orbit.example.tw/api/eco'));
    assert.ok(!on.isApi(`https://orbit.example.tw${TRIAL_ROOT}/law/`));
    assert.ok(!on.isApi('https://orbit.example.tw/__dev/apis/x'));
    assert.ok(!on.isApi('https://orbit.example.tw/__dev/law/api/x'));
    assert.ok(!on.isApi('https://other.example.tw/__dev/api/x'));
  }
});
