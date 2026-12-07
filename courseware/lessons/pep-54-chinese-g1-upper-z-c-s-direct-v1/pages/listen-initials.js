const title = '泡泡艇找发声图';
const sub = '听完一个声母，再让泡泡碰到对应的气流图。';
const levels = [
  {
    rounds: [
      { target: 'initial-z', cards: ['initial-z', 'initial-c'] },
      { target: 'initial-c', cards: ['initial-c', 'initial-z'] },
    ],
    drift: 18, pace: 0.72, tolerance: 61,
  },
  {
    rounds: [
      { target: 'initial-s', cards: ['initial-c', 'initial-z', 'initial-s'] },
      { target: 'initial-c', cards: ['initial-s', 'initial-c', 'initial-z'] },
    ],
    drift: 34, pace: 0.98, tolerance: 56,
  },
  {
    rounds: [
      { target: 'initial-z', cards: ['initial-s', 'initial-z', 'initial-c'] },
      { target: 'initial-s', cards: ['initial-c', 'initial-s', 'initial-z'] },
      { target: 'initial-c', cards: ['initial-z', 'initial-c', 'initial-s'] },
    ],
    drift: 44, pace: 1.25, tolerance: 51,
  },
];
const cues = levels.map(({ rounds }) => ({
  goal: rounds[0].target,
  steps: rounds.map(({ target }) => target),
  hint: 'vowel-hint',
  hint2: 'vowel-help',
  praise: 'vowel-praise',
}));
K.ready({ title, sub });
K.game(K.gameTemplates.wordBubbles({
  title, sub, levels, cues, voiceLead: true, stepVoiceLead: true,
  art: {
    icons: {
      'initial-z': '__IMG:unaspirated__',
      'initial-c': '__IMG:aspirated__',
      'initial-s': '__IMG:frication__',
    },
  },
}));
