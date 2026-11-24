import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../../../student-web/package.json', import.meta.url));
const sharp = require('sharp');
const dataUrl = new URL('./lecture-diagram-data.json', import.meta.url);
export const plan = JSON.parse(await readFile(dataUrl, 'utf8'));
const palette = { paper: '#fff2d5', pine: '#284c3c', ochre: '#a7472b', moss: '#cbd7b1', peach: '#ebbd90' };
const sprite = await readFile(new URL(plan.sourceSprite.file, import.meta.url));
if (createHash('sha256').update(sprite).digest('hex') !== plan.sourceSprite.sha256) throw new Error('Sprite SHA mismatch');
const trimmed = await sharp(sprite).trim({ threshold: 8 }).png().toBuffer();
const clip = 'data:image/png;base64,' + trimmed.toString('base64');

const rect = (x, y, width, height, fill, stroke = 'none', line = 0, radius = 0) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${line}"/>`;
const line = (x1, y1, x2, y2, color = palette.pine, width = .7) =>
  `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
const text = (value, x, y, size, anchor = 'middle') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" dominant-baseline="central" font-family="Arial,sans-serif" font-weight="700" font-size="${size}" fill="${palette.pine}">${value}</text>`;

function object(x, y, height, taken = false, width = height * .45) {
  const image = `<image href="${clip}" x="${x - width / 2}" y="${y - height / 2}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"/>`;
  return (taken ? `<g opacity=".24">${image}</g>` : image)
    + (taken ? line(x - width * .45, y + height * .42, x + width * .45, y - height * .42, palette.ochre, 1.35) : '');
}

function board(quantity, expression) {
  const { total, tray, loose, takenTray, takenLoose } = quantity;
  if (tray !== 10 || loose !== total - 10 || takenTray + takenLoose !== quantity.taken
      || total - quantity.taken !== quantity.left) throw new Error('Invalid board quantity');
  const marks = [];
  let svg = rect(1.5, .5, 62, 28, palette.moss, palette.pine, .8, 1.4);
  for (let i = 0; i < 10; i++) {
    const x = 8 + (i % 5) * 12, y = 7.5 + Math.floor(i / 5) * 14;
    const taken = i >= 10 - takenTray;
    svg += rect(x - 5.5, y - 6.2, 11, 12.4, taken ? '#eadac3' : '#fbecd0', '#8d9e76', .4, .7);
    svg += object(x, y, 12.4, taken);
    marks.push({ group: 'tray', index: i, x, y, taken, height: 12.4 });
  }
  for (let i = 0; i < loose; i++) {
    const x = 72 + (i % 2) * 12, y = 7.5 + Math.floor(i / 2) * 14;
    const taken = i >= loose - takenLoose;
    svg += object(x, y, 12.4, taken);
    marks.push({ group: 'loose', index: i, x, y, taken, height: 12.4 });
  }
  svg += text(expression.replaceAll(' ', ''), 45, 36, 12.5);
  return { svg, marks, expression, expressionCssSize: 12.5 };
}

function grouped(quantity) {
  const { total, taken, left } = quantity;
  if (taken + left !== total) throw new Error('Invalid grouped quantity');
  const marks = [];
  let svg = '';
  for (const [count, y, fill, group] of [[taken, 7, palette.peach, 'taken'], [left, 21, palette.moss, 'left']]) {
    const pitch = 11;
    svg += rect(3, y - 6.5, count * pitch + 2, 13, fill, palette.pine, .6, .9);
    for (let i = 0; i < count; i++) {
      const x = 9 + i * pitch;
      svg += object(x, y, 12);
      marks.push({ group, index: i, x, y, height: 12 });
    }
  }
  const expression = `${taken}+${left}=${total}`;
  svg += text(expression, 45, 36.5, 12.5);
  return { svg, marks, expression, expressionCssSize: 12.5 };
}

function family(quantity) {
  const { total, taken, left } = quantity;
  if (taken + left !== total) throw new Error('Invalid quantity family');
  const marks = [];
  let svg = '', offset = 5;
  for (const [count, fill, group] of [[taken, palette.peach, 'taken'], [left, palette.moss, 'left']]) {
    svg += rect(offset, .3, count * 6.7, 9.4, fill, palette.pine, .5, .7);
    for (let i = 0; i < count; i++) {
      const x = offset + 3.35 + i * 6.7;
      svg += object(x, 5, 8.7);
      marks.push({ group, index: i, x, y: 5, height: 8.7 });
    }
    offset += count * 6.7 + 5;
  }
  const expressions = [`${taken}+${left}=${total}`, `${total}−${taken}=${left}`, `${total}−${left}=${taken}`];
  expressions.forEach((expression, i) => { svg += text(expression, 45, 15 + i * 10.8, 11.2); });
  return { svg, marks, expressions, expressionCssSize: 11.2 };
}

function comparison(quantity) {
  const rows = quantity.examples;
  if (rows.length !== 3) throw new Error('Use three original comparison rows');
  const marks = [];
  let svg = '';
  rows.forEach(({ total, taken, left }, row) => {
    if (total - taken !== left) throw new Error('Invalid comparison quantity');
    const y = 7.1 + row * 14.1, pitch = 4, start = 24;
    svg += text(`${total}−${taken}`, 11.5, y, 10);
    for (let i = 0; i < total; i++) {
      const removed = i >= left, x = start + (i + .5) * pitch;
      svg += rect(start + i * pitch, y - 5.7, pitch, 11.4,
        removed ? '#eadac3' : palette.moss, '#71816c', .25, .2);
      svg += object(x, y, 10.5, removed, 3.6);
      marks.push({ row, index: i, x, y, taken: removed, height: 10.5 });
      if (i === 4 || i === 9) svg += line(start + (i + 1) * pitch, y - 5.7,
        start + (i + 1) * pitch, y + 5.7, palette.pine, .8);
    }
    svg += text(left, 89, y, 11.2, 'end');
  });
  return { svg, marks, rows, expressionCssSize: 10 };
}

function equality(quantity) {
  const marks = [], count = quantity.equalLeft;
  let svg = rect(4, .3, count * 9, 11.1, palette.moss, palette.pine, .6, .8);
  for (let i = 0; i < count; i++) {
    const x = 8.5 + i * 9;
    svg += object(x, 5.8, 10.5);
    marks.push({ group: 'left', index: i, x, y: 5.8, height: 10.5 });
  }
  const expressions = ['11−2=12−3', '12−3=13−4'];
  expressions.forEach((expression, i) => { svg += text(expression, 45, 21 + i * 15, 11.5); });
  return { svg, marks, expressions, expressionCssSize: 11.5 };
}

export function describeDiagram(key) {
  const entry = plan.diagrams[key];
  if (!entry) throw new Error('Unknown lecture diagram');
  const result = { board, grouped, family, comparison, equal: equality }[entry.kind](entry.quantity, entry.expression);
  if (result.marks.some(mark => mark.x < 0 || mark.x > 90 || mark.y - mark.height / 2 < 0 || mark.y + mark.height / 2 > 43)) {
    throw new Error('Diagram unit exceeds its display frame');
  }
  return { key, quantity: entry.quantity, ...result };
}

export async function renderDiagram(key) {
  const { svg } = describeDiagram(key);
  const output = new URL('../assets/' + key + '.png', import.meta.url);
  const original = await sharp(fileURLToPath(output)).metadata();
  const image = `<svg xmlns="http://www.w3.org/2000/svg" width="${original.width}" height="${original.height}" viewBox="0 0 90 43">`
    + rect(0, 0, 90, 43, palette.paper) + svg + '</svg>';
  await sharp(Buffer.from(image)).png().toFile(fileURLToPath(output));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const selected = process.argv.slice(2);
  const keys = selected.length ? selected : Object.keys(plan.diagrams);
  for (const key of keys) await renderDiagram(key);
  console.log('Rendered', keys.length, 'exact lecture diagrams; original lesson quantities retained');
}
