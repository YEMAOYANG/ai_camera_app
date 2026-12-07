import assert from 'node:assert/strict';
import test from 'node:test';
import { assertCriticalVisualPixelCapacity } from '../critical_visual_checks.mjs';

const check = { id: 'equals-line', sceneId: 'write-sign', speechActionId: 'write-sign-6',
  minimum: { width: 7, height: 2, area: 12 } };

test('actual onset crop can lose an integer column without changing CSS width', () => {
  const roi = { left: 285.25, top: 120, width: 7.5, height: 2 };
  assert.throws(() => assertCriticalVisualPixelCapacity(check, roi),
    /equals-line.*write-sign-6.*capacity 6x2\/12, minimum 7x2\/12/);
  assert.doesNotThrow(() => assertCriticalVisualPixelCapacity(check, { ...roi, left: 285 }));
  assert.doesNotThrow(() => assertCriticalVisualPixelCapacity(check, { ...roi, width: 8 }));
});

test('unknown alignment rejects only impossible size and area', () => {
  const upperBound = { unknownOrigin: true };
  const size = { width: 7.5, height: 2.9 };
  assert.doesNotThrow(() => assertCriticalVisualPixelCapacity(check, size, upperBound));
  assert.throws(() => assertCriticalVisualPixelCapacity(check, { ...size, width: 6.99 }, upperBound), /capacity 6x2/);
  assert.throws(() => assertCriticalVisualPixelCapacity(check, { ...size, height: 1.99 }, upperBound), /capacity 7x1/);
  assert.throws(() => assertCriticalVisualPixelCapacity({ ...check, minimum: { ...check.minimum, area: 15 } },
    size, upperBound), /capacity 7x2\/14/);
});
