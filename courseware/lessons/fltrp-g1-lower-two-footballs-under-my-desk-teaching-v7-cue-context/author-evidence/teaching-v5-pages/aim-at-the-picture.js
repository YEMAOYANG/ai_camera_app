const pictures = {
  "chair-under-b": "__IMG:bubble-one-basketball-under-chair__",
  "chair-on-b": "__IMG:bubble-one-basketball-on-chair__",
  "chair-under-f": "__IMG:bubble-one-football-under-chair__",
  "desk-under-f1": "__IMG:bubble-one-football-under-desk__",
  "desk-under-f2": "__IMG:bubble-two-footballs-under-desk__",
  "desk-on-f2": "__IMG:bubble-two-footballs-on-desk__",
  "desk-under-b2": "__IMG:bubble-two-basketballs-under-desk__",
  "desk-on-b2": "__IMG:bubble-two-basketballs-on-desk__",
  "desk-on-p3": "__IMG:bubble-three-ping-pong-on-desk__",
  "box-p3": "__IMG:bubble-three-ping-pong-in-box__",
  "box-p5": "__IMG:bubble-five-ping-pong-in-box__",
};

const retry = ["再听一遍，先找球。", "看清被照亮的那张图。"];
const levels = [
  {
    rounds: [
      {target: "chair-under-b", cards: ["chair-under-b", "chair-on-b"]},
      {target: "chair-on-b", cards: ["chair-under-b", "chair-on-b"]},
    ],
    drift: 5, pace: 0.52, tolerance: 62, hints: retry,
  },
  {
    rounds: [
      {target: "box-p3", cards: ["desk-on-p3", "box-p3", "box-p5"]},
      {target: "desk-under-b2", cards: ["desk-under-f2", "desk-on-b2", "desk-under-b2"]},
      {target: "chair-under-f", cards: ["chair-under-f", "chair-under-b", "desk-under-f1"]},
    ],
    drift: 14, pace: 0.74, tolerance: 58, hints: retry,
  },
  {
    rounds: [
      {target: "desk-on-p3", cards: ["box-p5", "box-p3", "desk-on-p3"]},
      {target: "desk-under-f1", cards: ["desk-under-f2", "desk-under-f1", "chair-under-f"]},
      {target: "box-p5", cards: ["box-p5", "desk-on-p3", "box-p3"]},
      {target: "desk-on-f2", cards: ["desk-on-b2", "desk-on-f2", "desk-under-f2"]},
    ],
    drift: 23, pace: 0.91, tolerance: 54, hints: retry,
  },
];
const bubbleCues = [
  {goal: "hear-below-chair", steps: ["hear-below-chair", "hear-on-chair"], hint: "hear-again", hint2: "hear-compare", praise: "hear-win"},
  {goal: "hear-three-in-box", steps: ["hear-three-in-box", "hear-two-below-desk", "hear-foot-below-chair"], hint: "hear-again", hint2: "hear-compare", praise: "hear-win"},
  {goal: "hear-three-on-desk", steps: ["hear-three-on-desk", "hear-one-below-desk", "hear-five-in-box", "hear-two-on-desk"], hint: "hear-again", hint2: "hear-compare", praise: "hear-win"},
];

K.ready({title: "听清楚，吹泡泡", sub: "听口令，开船到对应图片下，再吹泡泡。"});
const bubble = K.gameTemplates.wordBubbles({
  voiceLead: true,
  stepVoiceLead: true,
  levels,
  cues: bubbleCues,
  art: {
    backdrop: "__IMG:equipment-corner__",
    frames: ["__IMG:boat__", "__IMG:boat__"],
    sticker: "__IMG:star__",
    icons: pictures,
  },
  doneText: "泡泡都碰到了符合口令的图。",
});
bubble.onState = (_game, state) => {
  if (state.pause === false) {
    for (const anchor of K.$$(".teach-hl")) anchor.classList.remove("teach-hl");
  }
};
K.game(bubble);
