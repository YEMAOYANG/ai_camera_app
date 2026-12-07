import assert from 'node:assert/strict';
import test from 'node:test';
import { symbolicMarbleCardPixels } from '../authored_action_excerpt.mjs';

test('same-crop symbolic card needs its painted fill and central ink extent', () => {
  const width = 28, height = 20;
  const card = { fill: [255, 247, 228], ink: [23, 60, 55] };
  const pixels = Buffer.from(Array(width * height).fill([...card.fill, 255]).flat());
  const measure = () => symbolicMarbleCardPixels(pixels, width, height, card);
  const ink = (x, y) => pixels.set([...card.ink, 255], (y * width + x) * 4);
  assert.throws(measure, /center/);
  for (let y = 0; y < height; y++) { ink(0, y); ink(width - 1, y); }
  assert.throws(measure, /center/);
  for (let y = 3; y < 16; y++) for (let x = 10; x < 18; x++) ink(x, y);
  assert.equal(measure(), 416);
  pixels.fill(0);
  assert.throws(measure, /fill/);
});
