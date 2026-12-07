import assert from 'node:assert/strict';
import test from 'node:test';
import { waitForNativeClassroomStart } from '../native_classroom_start.mjs';

function fixture({ hasStart = false, hasRendered = false }) {
  let clicks = 0;
  const rendered = { first() { return this; }, isVisible: async () => hasRendered };
  const splash = {
    isVisible: async () => hasStart,
    click: async () => { clicks++; },
    or(other) {
      assert.equal(other, rendered);
      return { first: () => ({ waitFor: async ({ state }) => {
        assert.equal(state, 'visible');
        if (!(hasStart || hasRendered)) throw new Error('Timed out before classroom rendering');
      } }) };
    },
  };
  return { clicks: () => clicks, frame: {
    getByRole(role, options) {
      assert.equal(role, 'button');
      assert.deepEqual(options, { name: '开始上课', exact: true });
      return splash;
    },
    locator(selector) {
      // Simulated compact layout has no visible scene-item/sidebar.
      assert.equal(selector, '[data-mira-rendered-scene]:visible');
      return rendered;
    },
  } };
}
test('first visit uses the actual Start control', async () => {
  const start = fixture({ hasStart: true });
  assert.equal(await waitForNativeClassroomStart(start.frame), 'start-button');
  assert.equal(start.clicks(), 1);
});
test('compact resumed classroom uses rendered scene even with no visible sidebar', async () => {
  const resumed = fixture({ hasRendered: true });
  assert.equal(await waitForNativeClassroomStart(resumed.frame), 'rendered-classroom');
  assert.equal(resumed.clicks(), 0);
});
test('fails closed while neither splash nor scene has rendered', async () => {
  await assert.rejects(waitForNativeClassroomStart(fixture({}).frame), /Timed out/);
});
