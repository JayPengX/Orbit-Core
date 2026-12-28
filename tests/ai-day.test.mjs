// The family's AI money a day (ai-day.js, Jay 12-28: one mechanism over every AI call): today's
// calls' cost against 設定's NT$ ceiling, a person's taps and shared work alike.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './fake-d1.mjs';
import { useAiDay, aiDayNow, aiDayOut, forgetAiDay, dayStart } from '../ai-day.js';
import { logCall } from '../gemini-use.js';
import { DEV, capOf } from '../kit/brand.mjs';

// A day's calls: Haiku at US$0.1 in and 0.5 out a million tokens.
const haiku = async (env, at, n) => {
  for (let i = 0; i < n; i++) await logCall(env, { feature: 'news-edit', model: 'claude-haiku-5-5', status: 200, usage: { promptTokenCount: 1_000_000, candidatesTokenCount: 0 }, at });
};

test('today’s calls against the ceiling, at the day’s rate; yesterday’s and refused ones never count', async () => {
  const env = { STORE: fakeD1() };
  const now = Date.parse('2026-12-28T12:00:00+08:00');
  const was = useAiDay(() => ({ twd: 32, rate: 32 }));
  try {
    await haiku(env, dayStart(now) - 1000, 50);
    await haiku(env, dayStart(now) + 1000, 5);
    await logCall(env, { feature: 'news-edit', model: 'claude-haiku-5-5', status: 429, usage: { promptTokenCount: 1_000_000 }, at: now - 1000 });
    const d = await aiDayNow(env, now);
    assert.ok(Math.abs(d.usd - 0.5) < 1e-9, 'five calls of US$0.10 today');
    assert.equal(d.capUsd, 1);
    assert.equal(d.out, false);
    await haiku(env, now - 500, 5);
    forgetAiDay();
    assert.equal(await aiDayOut(env, now), true, 'US$1.00 spent of US$1.00: none more today');
    forgetAiDay();
    assert.equal(await aiDayOut(env, dayStart(now) + 86_400_000 + 1000), false, 'a new Taiwan day: all of it again');
  } finally {
    useAiDay(was);
  }
});

test('0 pauses every AI; no ceiling read (no Worker): never a stop', async () => {
  const env = { STORE: fakeD1() };
  const was = useAiDay(() => ({ twd: 0, rate: 32 }));
  try {
    assert.equal(await aiDayOut(env), true);
    useAiDay(null);
    assert.equal(await aiDayOut(env), false);
  } finally {
    useAiDay(was);
  }
});

test('settings: one money ceiling, shared work’s safety ceilings, each app’s taps a switch (Jay 12-28)', () => {
  assert.equal(DEV.aiMoneyDay.def, 30);
  assert.equal(DEV.aiMoneyDay.unit, 'NT$');
  for (const k of ['aiNewsEdit', 'aiClassNews', 'aiLawWeekly', 'aiSecurities']) assert.equal(DEV[k].group, 'aiShared', k);
  assert.deepEqual([DEV.aiNewsEdit.def, DEV.aiClassNews.def, DEV.aiLawWeekly.def, DEV.aiSecurities.def], [500, 200, 50, 300]);
  const taps = Object.entries(DEV).filter(([, d]) => d.group === 'aiApps');
  assert.ok(taps.length >= 15 && taps.every(([, d]) => d.def === true), 'every app’s taps on by default');
  assert.equal(capOf(undefined, true), Infinity);
  assert.equal(capOf(false, true), 0);
  assert.equal(capOf(120, 500), 120);
  assert.equal(capOf(undefined, 500), 500);
  // (class-news and class-ask, law-weekly and law-doc-read: no longer one count between a tap and shared work.)
  const of = f => Object.keys(DEV).find(k => DEV[k].ai?.includes(f));
  assert.notEqual(of('class-news'), of('class-ask'));
  assert.notEqual(of('law-weekly'), of('law-doc-read'));
});
