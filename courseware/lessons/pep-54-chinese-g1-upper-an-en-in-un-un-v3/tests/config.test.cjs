const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const kit = path.resolve(root, "../../kit/game_templates");
const read = name => fs.readFileSync(name, "utf8");
const lesson = JSON.parse(read(path.join(root, "lesson.json")));
const audio = JSON.parse(read(path.join(root, "required-audio.json")));
const catalog = JSON.parse(read(path.join(kit, "catalog.json")));

function approvedConfig(name, page) {
  assert.ok(catalog.templates.find(row => row.id === name).versions
    .some(version => version.version === 1 && version.status === "可用" && version.ownerApprovedOn));
  const K = { gameTemplates: {}, ready() {}, game(config) { K.config = config; } };
  const Classic = {
    validToken: value => typeof value === "string" && !!value.trim() && [...value].length <= 18,
    create(config, factory) {
      config.levels.forEach((level, index) => factory.validate(level, index));
      return config;
    },
  };
  const context = vm.createContext({ K, Classic, URL, document: {baseURI: "https://classroom.example/"} });
  vm.runInContext(read(path.join(kit, name + ".js")), context);
  vm.runInContext(read(path.join(root, "pages", page + ".js")), context);
  assert.equal(K.config.levels.length, 3);
  return K.config;
}

test("slide model accepts all layouts and the exact printed two-piece forms", () => {
  const config = approvedConfig("slideMerge", "nasal-slide");
  for (const level of config.levels) {
    assert.ok(level.board.flat().filter(Boolean).length <= 4);
    for (const [initial, rime, whole] of level.pairs) {
      assert.equal(initial + rime, whole);
      assert.ok(audio.bookTwoPartExamples.includes(whole));
    }
  }
});

test("listening distinguishes each final from the corresponding whole syllable", () => {
  const config = approvedConfig("wordBubbles", "nasal-bubbles");
  const registered = lesson.scenes.find(scene => scene.page === "nasal-bubbles").gameAudio;
  assert.ok(config.voiceLead && config.stepVoiceLead);
  config.levels.forEach((level, i) => level.rounds.forEach(({ target }, j) => {
    const cue = config.cues[i].steps[j];
    assert.equal(cue, "verified-" + audio.requiredRoles[target] + "-wav");
    assert.equal(registered[cue], undefined);
  }));
});

test("all six independent answers and each visual are declared", () => {
  const questions = lesson.scenes.find(scene => scene.type === "quiz").questions;
  assert.equal(questions.length, 6);
  assert.equal(questions.map(q => q.answer[0]).join(""), "BACBAC");
  for (const q of questions)
    for (const option of Object.values(q.options))
      assert.ok(lesson.images[option.visual.image]);
});

test("pure audio games and quiz never compare equivalent written forms", () => {
  const pairs = audio.noPureAudioOrthographyChoice.sets;
  const b = approvedConfig("wordBubbles", "nasal-bubbles");
  for (const level of b.levels)
    for (const round of level.rounds)
      for (const pair of pairs)
        assert.ok(pair.filter(symbol => round.cards.includes(symbol)).length < 2);
  const assessment = lesson.scenes.find(scene => scene.type === "quiz").questions
    .find(item => item.id === "whole-kind");
  assert.equal(Object.values(assessment.options).map(option => option.label).join(","), "yun,yuan,yin");
});
