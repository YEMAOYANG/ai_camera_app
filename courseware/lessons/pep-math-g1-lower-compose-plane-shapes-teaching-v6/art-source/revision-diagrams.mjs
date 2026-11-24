import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../../../student-web/package.json', import.meta.url));
const sharp = require('sharp');
const paper = '#fcf0d3';
const ink = '#2c5348';
const grid = '#625d45';
const moss = '#7da88c';
const orange = '#efb16f';
const sky = '#8eb7c8';
const plum = '#d7897e';
const outline = '#8a4127';
const diagrams = new Map();
const quizCard = [272, 232];

function rectangle(x, y, width, height) {
  return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
}

function translate(points, left, top, scale = 1) {
  return points.map(([x, y]) => [left + x * scale, top + y * scale]);
}

function polygon(points, fill, stroke = ink, width = 4, dash = '') {
  const coordinates = points.map((p) => p.join(',')).join(' ');
  return `<polygon points="${coordinates}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
}

function line(x, y, endX, endY, stroke = grid, width = 3, dash = '') {
  return `<line x1="${x}" y1="${y}" x2="${endX}" y2="${endY}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
}

function goal(points) {
  return polygon(points, 'none', outline, 4, '8 6');
}

function card(id, markup, size = quizCard) {
  diagrams.set(id, { markup, size });
}

function pieceWithGrid(x, y, columns, rows, unit, fill) {
  const vertical = Array.from({ length: columns - 1 }, (_, i) =>
    line(x + (i + 1) * unit, y, x + (i + 1) * unit, y + rows * unit));
  const horizontal = Array.from({ length: rows - 1 }, (_, i) =>
    line(x, y + (i + 1) * unit, x + columns * unit, y + (i + 1) * unit));
  return polygon(rectangle(x, y, columns * unit, rows * unit), fill) + vertical.join('') + horizontal.join('');
}

card('rect-short-result',
  pieceWithGrid(36, 128, 2, 1, 54, moss) + pieceWithGrid(144, 128, 2, 1, 54, orange), [288, 308]);
card('rect-long-result',
  pieceWithGrid(178, 15, 2, 1, 54, moss) + pieceWithGrid(178, 69, 2, 1, 54, orange), [464, 138]);
card('rect-other-result',
  pieceWithGrid(151, 15, 3, 1, 54, moss) + pieceWithGrid(151, 69, 3, 1, 54, orange), [464, 138]);

const schoolDiagram = [420, 260];
function tilePicture(cells, left, top, unit) {
  const colors = [moss, orange, sky, plum, '#c9bf78', '#8aa9a3'];
  return cells.map(([x, y], index) =>
    polygon(rectangle(left + x * unit, top + y * unit, unit, unit), colors[index])).join('');
}
card('bench-square-borders',
  polygon(rectangle(45, 55, 82, 82), moss) + polygon(rectangle(127, 137, 82, 82), orange) +
  polygon(rectangle(279, 67, 82, 82), moss) + polygon(rectangle(333, 109, 82, 82), orange) +
  polygon(rectangle(505, 105, 82, 82), moss) + polygon(rectangle(587, 105, 82, 82), orange), [710, 274]);
card('four-row-view', tilePicture([[0, 0], [1, 0], [2, 0], [3, 0]], 44, 88, 83), schoolDiagram);
card('four-square-view', tilePicture([[0, 0], [1, 0], [0, 1], [1, 1]], 110, 30, 100), schoolDiagram);
const triangleHeight = Math.sqrt(3);
const littleTriangles = [
  [[1, triangleHeight], [2, 0], [3, triangleHeight]],
  [[0, 2 * triangleHeight], [1, triangleHeight], [2, 2 * triangleHeight]],
  [[2, 2 * triangleHeight], [3, triangleHeight], [4, 2 * triangleHeight]],
  [[1, triangleHeight], [3, triangleHeight], [2, 2 * triangleHeight]],
];
card('many-triangles-view', littleTriangles.map((points, index) =>
  polygon(translate(points, 82, 20, 64), [moss, orange, sky, plum][index])).join(''), schoolDiagram);
card('many-squares-view', tilePicture([[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]], 99, 56, 74), schoolDiagram);

const smallTriangle = [[0, 0], [79, 0], [0, 79]];
const turnedTriangle = [[79, 0], [79, 79], [0, 79]];
card('v5-edge-corner', polygon(translate(smallTriangle, 57, 74), moss) +
  polygon(translate(smallTriangle, 136, 74), orange));
card('v5-edge-seam', polygon(translate(smallTriangle, 83, 62, 1.35), moss) +
  polygon(translate(turnedTriangle, 83, 62, 1.35), orange));
card('v5-edge-overlap', polygon(translate(smallTriangle, 61, 57, 1.25), moss) +
  polygon(translate(smallTriangle, 90, 74, 1.25), orange));

for (const [word, columns] of [['four', 4], ['five', 5], ['six', 6]]) {
  const unit = 31;
  const left = (quizCard[0] - columns * unit) / 2;
  card(`v5-rect-${word}`, pieceWithGrid(left, 54, columns, 2, unit, moss) +
    pieceWithGrid(left, 116, columns, 2, unit, orange));
}

const givenWindow = [[0, 0], [4, 0], [1, 3], [0, 3]];
const windowCorner = [[1, 3], [4, 0], [4, 3]];
card('v5-corner-plan', polygon(translate(givenWindow, 48, 50, 44), moss) +
  goal(translate(windowCorner, 48, 50, 44)));
for (const [id, width, height] of [['fit', 3, 3], ['small', 2, 2], ['narrow', 2, 3]]) {
  const unit = 44;
  const left = (quizCard[0] - width * unit) / 2;
  const top = (quizCard[1] - height * unit) / 2;
  card(`v5-corner-${id}`, polygon(translate([[0, height], [width, 0], [width, height]], left, top, unit), orange));
}

const windowTiles = {
  square: [[0, 0], [1, 0], [0, 1], [1, 1]],
  fit: [[0, 0], [0, 1], [1, 1], [2, 1]],
  zigzag: [[0, 0], [1, 0], [1, 1], [2, 1]],
};
const windowFrame = [[0, 0], [1, 0], [1, 1], [3, 1], [3, 2], [0, 2]];
const tileSide = 52;
card('v5-window-outline', goal(translate(windowFrame, 58, 63, tileSide)));
for (const [name, cells] of Object.entries(windowTiles)) {
  const left = name === 'square' ? 84 : 58;
  const tileColors = [moss, orange, sky, plum];
  card(`v5-window-${name}`, cells.map(([x, y], index) =>
    polygon(rectangle(left + x * tileSide, 63 + y * tileSide, tileSide, tileSide), tileColors[index])).join(''));
}

const foldSquare = polygon(rectangle(64, 44, 144, 144), moss);
card('v5-fold-corners', foldSquare + line(64, 44, 208, 188, outline, 5, '10 7'));
card('v5-fold-midline', foldSquare + line(136, 44, 136, 188, outline, 5, '10 7'));
card('v5-fold-other', foldSquare + line(136, 44, 64, 188, outline, 5, '10 7'));
card('v5-fold-pieces', polygon(translate(smallTriangle, 30, 68, 1.15), moss) +
  polygon(translate(turnedTriangle, 151, 68, 1.15), orange));

function roundPiece(x, y, r, quadrant, color) {
  const quadrants = [
    [x + r, y, x, y + r], [x, y + r, x - r, y],
    [x - r, y, x, y - r], [x, y - r, x + r, y],
  ];
  const [startX, startY, endX, endY] = quadrants[quadrant];
  return `<path d="M${x} ${y}L${startX} ${startY}A${r} ${r} 0 0 1 ${endX} ${endY}Z" fill="${color}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>`;
}

const radius = 77;
const roundPlan = [moss, sky, plum].map((color, index) => roundPiece(136, 116, radius, index, color)).join('');
card('v5-round-plan', roundPlan +
  `<path d="M136 ${116 - radius}A${radius} ${radius} 0 0 1 ${136 + radius} 116" fill="none" stroke="${outline}" stroke-width="5" stroke-dasharray="8 6"/>`);
card('v5-round-fit', roundPiece(98, 154, radius, 3, orange));
card('v5-round-small', roundPiece(112, 140, 53, 3, orange));
card('v5-round-point', polygon([[98, 154], [98, 154 - radius], [98 + radius, 154]], orange));

for (const [id, { markup, size: [width, height] }] of diagrams) {
  const canvas = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${paper}"/>${markup}</svg>`;
  const destination = fileURLToPath(new URL(`../assets/${id}.png`, import.meta.url));
  await sharp(Buffer.from(canvas)).png().toFile(destination);
}
