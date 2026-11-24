const title = '泡泡艇听声找图';

const panels = {
  count: '__IMG:count-lanterns__',
  grow: '__IMG:grow-leaf__',
  ask: '__IMG:ask-scene__',
  answer: '__IMG:answer-scene__',
};
const hints = ['再听声音说了什么，想想画里在做什么。', '图卡慢下来了，看到亮图再开船。'];
const levels = [
  {
    rounds: [
      {target: 'count', cards: ['count', 'grow']},
      {target: 'grow', cards: ['count', 'grow']},
    ],
    drift: 12, pace: 0.60, tolerance: 62, hints,
  },
  {
    rounds: [
      {target: 'grow', cards: ['ask', 'grow', 'count']},
      {target: 'ask', cards: ['grow', 'count', 'ask']},
      {target: 'count', cards: ['count', 'ask', 'grow']},
    ],
    drift: 32, pace: 0.94, tolerance: 57, hints,
  },
  {
    rounds: [
      {target: 'answer', cards: ['grow', 'ask', 'answer']},
      {target: 'ask', cards: ['answer', 'ask', 'count']},
      {target: 'grow', cards: ['grow', 'answer', 'ask']},
      {target: 'count', cards: ['ask', 'count', 'answer']},
    ],
    drift: 43, pace: 1.22, tolerance: 51, hints,
  },
];
const recordings = [
  {goal: 'listen-count', steps: ['listen-count', 'listen-grow'], hint: 'bubble-hint', hint2: 'bubble-hint-again', praise: 'bubble-praise'},
  {goal: 'listen-grow', steps: ['listen-grow', 'listen-ask', 'listen-count'], hint: 'bubble-hint', hint2: 'bubble-hint-again', praise: 'bubble-praise'},
  {goal: 'listen-answer', steps: ['listen-answer', 'listen-ask', 'listen-grow', 'listen-count'], hint: 'bubble-hint', hint2: 'bubble-hint-again', praise: 'bubble-praise'},
];

K.ready({title, sub: '开小艇对准符合口令的图，再吹泡泡。'});
K.stage().append(K.$('#rain-listen-symbol'), K.$('#rain-first-count'));
const scene = K.gameTemplates.wordBubbles({
  levels,
  cues: recordings,
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    sticker: '__IMG:drop-small__',
    frames: ['__IMG:rain-boat__', '__IMG:rain-boat-pop__'],
    icons: panels,
  },
  doneText: '每一轮的泡泡都碰到了口令里的图。',
});
scene.onState = (_game, state) => {
  if (state.pause === false) {
    for (const anchor of K.$$('.teach-hl', K.stage())) anchor.classList.remove('teach-hl');
  }
};
K.game(scene);
