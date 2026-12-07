const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const kit = path.resolve(root, "../../kit/game_templates");
const read = f => fs.readFileSync(f, "utf8");
const audio = JSON.parse(read(path.join(root, "required-audio.json")));
const lesson = JSON.parse(read(path.join(root, "lesson.json")));
const catalog = JSON.parse(read(path.join(kit, "catalog.json")));

function load(factory, authoringPage) {
  const entry = catalog.templates.find(item => item.id === factory);
  assert.ok(entry.versions.some(item => item.version === 1 && item.status === "可用" && item.ownerApprovedOn));
  const K = { gameTemplates: {}, ready() {}, game(config) { K.config = config; } };
  const Classic = {
    validToken: value => typeof value === "string" && !!value.trim() && [...value].length <= 18,
    create(config, definition) {
      config.levels.forEach((level, i) => definition.validate(level, i));
      return config;
    },
  };
  const context = vm.createContext({ K, Classic });
  vm.runInContext(read(path.join(kit, factory + ".js")), context);
  vm.runInContext(read(path.join(root, "pages", authoringPage + ".js")), context);
  assert.equal(K.config.levels.length, 3);
  return K.config;
}

test("slide combinations use the exact printed forms", () => {
  const config = load("slideMerge", "ao-ou-iu-merge");
  for (const level of config.levels) {
    for (const [initial, rime, candidate] of level.pairs) {
      assert.equal(initial + rime, candidate);
      assert.ok(audio.blendAndWord.includes(candidate));
    }
  }
});

test("every target rime waits for its unbound authentic recording", () => {
  const config = load("wordBubbles", "ao-ou-iu-bubbles");
  const cueByAccent = { āo:"ao1", ōu:"ou1", iú:"iu2", ǎo:"ao3", ǒu:"ou3", iù:"iu4", ào:"ao4", óu:"ou2", iǔ:"iu3" };
  const registered = lesson.scenes.find(scene => scene.page === "ao-ou-iu-bubbles").gameAudio;
  assert.ok(config.voiceLead && config.stepVoiceLead);
  config.levels.forEach((level, i) => level.rounds.forEach((round, j) => {
    const role = cueByAccent[round.target];
    assert.ok(audio.rimes.includes(role));
    const cue = config.cues[i].steps[j];
    assert.equal(cue, "verified-rime-" + role + "-wav");
    assert.equal(registered[cue], undefined);
  }));
});

test("each picture or target glyph and each answer position is declared", () => {
  const questions = lesson.scenes.find(scene => scene.type === "quiz").questions;
  assert.equal(questions.length, 6);
  assert.equal(questions.map(q => q.answer[0]).join(""), "BACBAC");
  for (const q of questions)
    for (const option of Object.values(q.options))
      assert.ok(lesson.images[option.visual.image]);
});
