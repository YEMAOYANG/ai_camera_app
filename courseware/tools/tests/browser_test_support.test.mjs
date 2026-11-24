import assert from 'node:assert/strict';
import test from 'node:test';
import { browserFixtureEnabled, browserFixtureOptions, launchBrowserFixture } from './browser_test_support.mjs';

function fixture(freeGiB = 6) {
  const calls = { disk: 0, launch: 0 };
  const browser = { launch: async options => { calls.launch++; return { options }; } };
  const guard = { env: { MIRA_COURSEWARE_BROWSER_TESTS: '1', MIRA_TASK_TMPDIR: '/private/fixture' },
    statPath: async () => ({ mode: 0o40700 }),
    filesystem: async () => { calls.disk++; return { bavail: freeGiB * 1024 ** 3, bsize: 1 }; } };
  return { browser, guard, calls };
}

test('default browser fixtures are explicitly skipped and never call launch or disk probes', async () => {
  for (const value of [undefined, '', '0', 'true']) {
    const f = fixture(); f.guard.env.MIRA_COURSEWARE_BROWSER_TESTS = value;
    assert.equal(browserFixtureEnabled(f.guard.env), false);
    assert.match(browserFixtureOptions({ timeout: 1000 }, f.guard.env).skip, /scheduled slot/);
    await assert.rejects(launchBrowserFixture(f.browser, {}, f.guard), /not explicitly opted in/);
    assert.deepEqual(f.calls, { disk: 0, launch: 0 });
  }
});

test('an opted-in fixture still refuses low disk before browser launch', async () => {
  const f = fixture(4.99);
  assert.equal(browserFixtureOptions({}, f.guard.env).skip, false);
  await assert.rejects(launchBrowserFixture(f.browser, {}, f.guard), /below 5 GiB/);
  assert.deepEqual(f.calls, { disk: 1, launch: 0 });
});

test('missing or public task workspaces cannot launch an opted-in fixture', async () => {
  const missing = fixture(); delete missing.guard.env.MIRA_TASK_TMPDIR;
  await assert.rejects(launchBrowserFixture(missing.browser, {}, missing.guard), /task_tmp/);
  assert.equal(missing.calls.launch, 0);
  const publicDirectory = fixture(); publicDirectory.guard.statPath = async () => ({ mode: 0o40755 });
  await assert.rejects(launchBrowserFixture(publicDirectory.browser, {}, publicDirectory.guard), /not private/);
  assert.equal(publicDirectory.calls.launch, 0);
});

test('an explicitly scheduled private fixture with sufficient fresh disk forwards the exact launch options', async () => {
  const f = fixture(5), options = { channel: 'chrome', headless: true };
  const browser = await launchBrowserFixture(f.browser, options, f.guard);
  assert.equal(browser.options, options); assert.deepEqual(f.calls, { disk: 1, launch: 1 });
});
