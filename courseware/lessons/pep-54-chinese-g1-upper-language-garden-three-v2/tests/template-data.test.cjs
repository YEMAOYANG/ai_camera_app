const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const kit = path.resolve(root, "../../kit/game_templates");
const read = p => fs.readFileSync(p, "utf8");
const data = JSON.parse(read(path.join(root, "schedule-data.json")));
const lesson = JSON.parse(read(path.join(root, "lesson.json")));

function element(tag = "") {
  return {
    tag,
    children: [],
    append(child) { this.children.push(child); },
    appendChild(child) { this.append(child); },
    insertRow() { const row = element("tr"); this.append(row); return row; },
    insertCell() { const cell = element("td"); this.append(cell); return cell; },
  };
}

function stockFactory(template, page) {
  const anchor = element("section");
  const K = { gameTemplates: {}, ready() {}, game() {} };
  const Classic = {
    validToken: token => typeof token === "string" && !!token && [...token].length <= 18,
    create(config, definition) {
      config.levels.forEach((level, i) => definition.validate(level, i));
      return config;
    },
  };
  K.game = config => { K.config = config; };
  const document = { createElement: element, getElementById: () => anchor };
  const context = vm.createContext({ K, Classic, document });
  vm.runInContext(read(path.join(kit, template + ".js")), context);
  vm.runInContext(read(path.join(root, "pages", page + ".js")), context);
  return { config: K.config, table: anchor.children[0] };
}

test("game fixes the printed schedule lookup and renders all fifteen matching cells", () => {
  const { config, table } = stockFactory("listenDelivery", "garden-table-post");
  assert.equal(config.levels.length, 3);
  assert.equal(table.children.length, 4);
  const { days, rows } = data.schedule;
  assert.deepEqual(table.children[0].children.slice(1).map(cell => cell.textContent), days);
  rows.forEach((row, index) => {
    assert.equal(table.children[index + 1].children[0].textContent, row.label);
    assert.deepEqual(table.children[index + 1].children.slice(1).map(cell => cell.children[0].src),
      row.subjects.map(subject => `__IMG:${subject}-card__`));
  });
  data.routeCaseTargets.forEach((cases, index) => cases.forEach((item, j) => {
    const expected = rows.find(r => r.id === item.row).subjects[days.indexOf(item.day)];
    assert.equal(config.levels[index].orders[j].join(","), expected + "-card," + expected + "-dock");
    assert.equal(config.cues[index].steps[j * 2], `find-${index + 1}-${j + 1}`);
  }));
});

test("every sound round remains bound to the missing exact recording role", () => {
  const { config } = stockFactory("wordBubbles", "garden-sound-bubbles");
  assert.equal(config.levels.length, 3);
  assert.equal(config.voiceLead && config.stepVoiceLead, true);
  const registered = lesson.scenes.find(scene => scene.page === "garden-sound-bubbles").gameAudio;
  config.levels.forEach((level, index) => level.rounds.forEach((round, j) => {
    const required = config.cues[index].steps[j];
    assert.equal(required, `verified-initial-${round.target}-wav`);
    assert.equal(registered[required], undefined);
  }));
});

test("picture questions span all three answer positions", () => {
  const questions = lesson.scenes.find(scene => scene.type === "quiz").questions;
  assert.equal(questions.length, 6);
  assert.equal(questions.map(q => q.answer[0]).join(""), "BACBAC");
  for (const question of questions)
    for (const option of Object.values(question.options))
      assert.ok(lesson.images[option.visual.image]);
});
