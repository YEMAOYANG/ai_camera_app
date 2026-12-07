const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

function node() {
  return {
    style: {}, dataset: {}, children: [],
    append(...children) {
      for (const child of children) {
        if (child.parentNode) child.parentNode.children = child.parentNode.children.filter(old => old !== child);
        this.children.push(child);
        child.parentNode = this;
      }
    },
    appendChild(child) { this.append(child); },
    insertRow() { const row = node(); this.append(row); return row; },
    insertCell() { const cell = node(); this.append(cell); return cell; },
    setAttribute() {},
  };
}

function setup(page, name, stockDraw) {
  const body = node(), stage = node(), table = node();
  stage.append(table);
  body.classList = { toggle(name, value) { body[name] = value; } };
  const document = { body, baseURI: 'https://example.invalid/', createElement: node, getElementById: () => table };
  const stock = { draw: stockDraw };
  const context = vm.createContext({
    innerWidth: 448, innerHeight: 192, document, URL,
    DOMPoint: class { constructor(x, y) { this.x = x; this.y = y; } },
    K: { ready() {}, gameTemplates: { [name]: () => stock }, game() {} },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../pages', page), 'utf8'), context);
  return { body, table, stage, stock };
}

test('the same 15 schedule cells leave the scaled stage only in compact play', () => {
  let draws = 0;
  const { body, table, stage, stock } = setup('garden-table-post.js', 'listenDelivery', () => draws++);
  stock.draw({ state: 'play' }, {});
  assert.equal(table.parentNode, body);
  assert.equal(body['garden-table-compact'], true);
  const icons = table.children[0].children.slice(1).flatMap(row => row.children.slice(1).map(cell => cell.children[0].id));
  assert.equal(new Set(icons).size, 15);
  assert.equal(icons[1], 'garden-schedule-am1-2');
  stock.draw({ state: 'intro' }, {});
  assert.equal(table.parentNode, stage);
  assert.equal(body['garden-table-compact'], false);
  assert.equal(draws, 2);
});

test('glyph mirrors follow actual current board sources without intercepting input', () => {
  const icon = symbol => new URL(`__IMG:letter-${symbol}__`, 'https://example.invalid/').href;
  let drawn = ['z', 'zh'];
  const { body, stock } = setup('garden-sound-bubbles.js', 'wordBubbles', (game, c) => {
    drawn.forEach((symbol, index) => c.drawImage({ src: icon(symbol) }, 420 + index * 300, 200, 83, 83));
  });
  const game = { state: 'play', canvas: { width: 1280, height: 720,
    getBoundingClientRect: () => ({ left: 118, top: 36, width: 212, height: 119 }) } };
  let boardDraws = 0;
  const context = { getTransform() { return { transformPoint: point => point }; }, drawImage() { boardDraws++; } };
  const live = () => body.children.filter(child => child.dataset.authoredVisual && !child.hidden);
  stock.draw(game, context);
  assert.deepEqual(live().map(child => child.id), ['garden-sound-glyph-1-0', 'garden-sound-glyph-2-1']);
  assert.ok(live().every(child => child.style.cssText.includes('pointer-events:none')));
  drawn = ['c'];
  stock.draw(game, context);
  assert.deepEqual(live().map(child => child.textContent), ['c']);
  stock.draw({ ...game, state: 'intro' }, context);
  assert.equal(live().length, 0);
  assert.equal(boardDraws, 4);
});

test('compact schedule leaves stock canvas, frame and control styles untouched', () => {
  const styles = fs.readFileSync(path.join(__dirname, '../pages/garden-table-post.css'), 'utf8');
  const selectors = [...styles.matchAll(/([^{}]+)\s*\{/g)].map(match =>
    match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim().split(',').map(selector => selector.trim())).flat();
  assert.ok(selectors.every(selector => selector.startsWith('#course-table') ||
    selector.startsWith('.garden-table-compact #course-table')));
  assert.match(styles, /pointer-events:\s*none/);
  // The stock child frame is 448×192 with its canvas starting at 36.375
  // and ending at 155.625. Both bands fit outside that measured rectangle.
  const rowHeights = [...styles.matchAll(/tr:nth-child\(\d\) \{ (?:top|bottom): \d+(?:px)?; height: (\d+)px; \}/g)]
    .map(match => Number(match[1]));
  const width = Number(styles.match(/tr \{[\s\S]*?width: (\d+)px/)[1]);
  assert.deepEqual(rowHeights, [15, 19, 18, 18]);
  assert.ok(rowHeights[0] + rowHeights[1] < 36.375);
  assert.ok(192 - rowHeights[2] - rowHeights[3] > 155.625);
  assert.ok(224 + width / 2 < 338); // Stock control rail begins at local x338.
});
