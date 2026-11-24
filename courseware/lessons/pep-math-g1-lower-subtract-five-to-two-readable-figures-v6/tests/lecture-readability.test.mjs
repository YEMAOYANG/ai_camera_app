import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plan, describeDiagram } from '../art-source/lecture-diagrams.mjs';

const require = createRequire(new URL('../../../../student-web/package.json', import.meta.url));
const sharp = require('sharp');
const source = fileURLToPath(new URL('../', import.meta.url));
const root = path.resolve(source, '../../..');
const baseline = path.join(root, plan.baselineSource);
const digest = data => createHash('sha256').update(data).digest('hex');

test('all revised pictures keep the original recorded quantities and numerical methods', async () => {
  const original = await readFile(path.join(baseline, 'asset-provenance.json'));
  assert.equal(digest(original), plan.baselineProvenanceSha256);
  const provenance = JSON.parse(original);
  for (const [key, data] of Object.entries(plan.diagrams)) {
    assert.deepEqual(data.quantity, provenance.assets[key].quantity, key);
    const figure = describeDiagram(key);
    assert.equal((figure.svg.match(/<image /g) ?? []).length, figure.marks.length, key);
    assert.ok(figure.expressionCssSize >= 10, key);
    if (data.kind === 'board') {
      assert.equal(figure.marks.length, data.quantity.total, key);
      for (const [group, total, removed] of [['tray', 10, data.quantity.takenTray],
        ['loose', data.quantity.loose, data.quantity.takenLoose]]) {
        const marks = figure.marks.filter(mark => mark.group === group);
        assert.equal(marks.length, total, key);
        assert.equal(marks.filter(mark => mark.taken).length, removed, key);
      }
    } else if (data.kind === 'comparison') {
      for (const [row, expected] of data.quantity.examples.entries()) {
        const marks = figure.marks.filter(mark => mark.row === row);
        assert.equal(marks.length, expected.total, key);
        assert.equal(marks.filter(mark => mark.taken).length, expected.taken, key);
        assert.equal(marks.filter(mark => !mark.taken).length, expected.left, key);
      }
    } else {
      assert.equal(figure.marks.length, data.quantity.total ?? data.quantity.equalLeft, key);
    }
  }
});

test('source words, game code, quiz and every non-revised picture retain their frozen bytes', async () => {
  for (const name of ['lesson.json', 'official-notes.json', 'identity.json',
    'pages/choose-the-missing-part.html', 'pages/choose-the-missing-part.js',
    'pages/pair-the-trays.html', 'pages/pair-the-trays.js']) {
    assert.equal(digest(await readFile(path.join(source, name))), digest(await readFile(path.join(baseline, name))), name);
  }
  const lesson = JSON.parse(await readFile(path.join(source, 'lesson.json'), 'utf8'));
  for (const [key, image] of Object.entries(lesson.images)) {
    if (key in plan.diagrams) continue;
    assert.equal(digest(await readFile(path.join(source, image.file))),
      digest(await readFile(path.join(baseline, image.file))), key);
  }
});

function inkColumnRuns(pixels, width, height) {
  const runs = [];
  let run;
  for (let x = 0; x < width; x++) {
    let area = 0;
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      if (pixels[i] < 90 && pixels[i + 1] < 110 && pixels[i + 2] < 90) area++;
    }
    if (area) {
      if (!run) { run = { width: 0, area: 0 }; runs.push(run); }
      run.width++; run.area += area;
    } else run = undefined;
  }
  return runs;
}

test('the two-digit remainder 10 stays complete at the measured ninety-pixel display width', async () => {
  const png = await sharp(path.join(source, 'assets/same-three.png')).resize(90, 43).ensureAlpha()
    .extract({ left: 77, top: 28, width: 13, height: 15 }).raw().toBuffer();
  // Antialiased diagonal strokes can separate into several 4-connected
  // components. Two substantial horizontal glyph runs detect a lost digit.
  const runs = inkColumnRuns(png, 13, 15);
  assert.equal(runs.length, 2, 'both the 1 and 0 must remain visible');
  assert.ok(runs.every(run => run.width >= 3 && run.area >= 8));
});
