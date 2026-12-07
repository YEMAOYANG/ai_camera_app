const title = '泡泡艇听鼻尾';
const sub = '先听完整的一声，再找相配的韵母牌。';
const levels = [
  {
    rounds: [
      { target: 'contrast-front', cards: ['contrast-front', 'contrast-back'] },
      { target: 'contrast-back', cards: ['contrast-back', 'contrast-front'] },
    ],
    drift: 18, pace: 0.7, tolerance: 61,
  },
  {
    rounds: [
      { target: 'final-eng', cards: ['final-eng', 'final-ing'] },
      { target: 'final-ing', cards: ['final-eng', 'final-ing'] },
    ],
    drift: 33, pace: 0.96, tolerance: 56,
  },
  {
    rounds: [
      { target: 'final-ong', cards: ['final-ong', 'final-ang', 'final-eng'] },
      { target: 'final-ang', cards: ['final-ong', 'final-eng', 'final-ang'] },
      { target: 'final-eng', cards: ['final-ang', 'final-ong', 'final-eng'] },
    ],
    drift: 42, pace: 1.21, tolerance: 51,
  },
];
const cues = levels.map(({ rounds }) => ({
  goal: rounds[0].target,
  steps: rounds.map(({ target }) => target),
  hint: 'goal-help', hint2: 'retry-help', praise: 'praise-help',
}));
K.ready({ title, sub });
K.game(K.gameTemplates.wordBubbles({
  title, sub, levels, cues, voiceLead: true, stepVoiceLead: true,
  art: { icons: {
    'contrast-front': '__IMG:an__', 'contrast-back': '__IMG:ang__',
    'final-ang': '__IMG:ang__', 'final-eng': '__IMG:eng__',
    'final-ing': '__IMG:ing__', 'final-ong': '__IMG:ong__',
  } },
}));
