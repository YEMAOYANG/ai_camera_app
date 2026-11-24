import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../../../student-web/package.json', import.meta.url));
const sharp = require('sharp');
const pine = '#234c40', gold = '#f3c674', paper = '#fff1d1', green = '#d7ede1', red = '#a64329';
const width = 600, height = 300;
const box = (x, y, w, h, fill) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${fill}" stroke="${pine}" stroke-width="3"/>`;
const number = (value, x, y, size) =>
  `<text x="${x}" y="${y}" dominant-baseline="central" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="${size}" fill="${pine}">${value}</text>`;
const arrow = (x, y, end) =>
  `<path d="M${x} ${y}H${end}m-13 -9l13 9 -13 9" fill="none" stroke="${red}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
const ticket = (value, x, y, w, h, fill, size) => box(x, y, w, h, fill) + number(value, x + w / 2, y + h / 2, size);
const firstRow = Array.from({ length: 10 }, (_, index) => index + 1);
const initial = firstRow.slice(0, 3);
const rowEnd = firstRow.at(-1);
const lastThree = [98, 99, 100];

const opening = initial.map((n, index) => ticket(n, 29 + index * 200, 18, 140, 103, paper, 78)).join('')
  + arrow(177, 70, 219) + arrow(377, 70, 419)
  + firstRow.map((n, index) => box(27 + index * 55, 163, 49, 58, n === rowEnd ? gold : green)).join('')
  + `<path d="M546.5 221v9" stroke="${red}" stroke-width="4"/>`
  + number(rowEnd, 546.5, 256, 54);

const firstAndLast = [...initial, '…', firstRow[8]].map((n, index) =>
  ticket(n, 21 + index * 114, 19, 102, 99, n === '…' ? green : paper, 62)).join('')
  + lastThree.map((n, index) => ticket(n, 29 + index * 191, 173, 151, 106, n === 100 ? gold : green, 68)).join('')
  + arrow(373, 225, 406);

const figures = {
  'opening-count-row': { diagram: opening, proof: { firstNeighbors: initial, row: firstRow, lastCell: rowEnd } },
  'first-and-last-tickets': {
    diagram: firstAndLast, proof: { firstRowOneDigitNumbers: firstRow.slice(0, 9), lastThree },
  },
};

if (process.argv.includes('--describe')) {
  console.log(JSON.stringify(Object.fromEntries(Object.entries(figures).map(([key, item]) => [key, item.proof]))));
} else {
  for (const [key, { diagram }] of Object.entries(figures)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${box(2, 2, width - 4, height - 4, '#e1eddb')}${diagram}</svg>`;
    const output = fileURLToPath(new URL(`../assets/${key}.png`, import.meta.url));
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(output);
  }
}
