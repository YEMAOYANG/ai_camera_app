const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {resolve} = require("node:path");
const {test} = require("node:test");
const vm = require("node:vm");

const source = readFileSync(resolve(__dirname, "../pages/remaining-slots.js"), "utf8");

function railAt(board, state = "play", authoredState = false) {
  const rail = {
    style: {}, dataset: {},
    replaceChildren(...rows) { this.rows = rows; },
  };
  const makeNode = () => ({style: {cssText: ""}, children: [], append(child) { this.children.push(child); }});
  const document = {querySelector: () => rail, body: makeNode(), createElement: makeNode};
  const game = {draw() {}};
  const gameRuntime = {
    canvas: {getBoundingClientRect: () => board},
    state, data: {w: {index: 2, fill: [4, 0]}, level: {capacity: [4, 1], batches: [[], [], [1, 0]]}},
  };
  const K = {
    ready() {}, gameTemplates: {orchardCatch: () => game}, game() { return gameRuntime; }, onState() {},
  };
  vm.runInNewContext(source, {K, document});
  if (authoredState) K.onState({demo: true, level: 1, pause: true});
  else game.draw(gameRuntime);
  return rail;
}

test("bare frames keep the authentic basket targets in the center above the basket row", () => {
  for (const width of [640, 1000, 1280]) {
    const rail = railAt({top: 0, left: 0, width});
    assert.equal(rail.hidden, false);
    assert.equal(rail.style.top, "6px");
    assert.ok(Math.abs(parseFloat(rail.style.width) / width - 0.42) < 1e-12);
    assert.ok(Math.abs(parseFloat(rail.style.left) + parseFloat(rail.style.width) / 2 - width / 2) < 1e-9);
    assert.deepEqual(rail.rows.map(row => [row.id, row.children.length]),
      [["slots-left", 4], ["slots-bunch", 1], ["slots-right", 1]]);
  }
});

test("Native keeps the rail above the board, including when the round is complete", () => {
  const rail = railAt({top: 151, left: 126, width: 212}, "between");
  assert.equal(rail.style.top, "115px");
  assert.equal(rail.style.left, "126px");
  assert.equal(rail.style.width, "212px");
  assert.equal(rail.hidden, false);
  assert.equal(railAt({top: 0, left: 0, width: 640}, "ready").hidden, true);
});


test("teacher anchors exist immediately after applying authored state with no rendered frame", () => {
  const first = railAt({top: 0, left: 0, width: 640}, "play", true);
  assert.deepEqual(first.rows.map(row => row.id), ["slots-left", "slots-bunch", "slots-right"]);
});
