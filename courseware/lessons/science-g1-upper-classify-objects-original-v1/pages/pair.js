const rounds = [
  { queue: ['orange-pencil'], candidates: ['blue-pencil', 'orange-case'], pairs: [['orange-pencil', 'blue-pencil']] },
  { queue: ['green-case'], candidates: ['blue-case', 'green-pencil', 'orange-pencil'], pairs: [['green-case', 'blue-case']] },
  { queue: ['orange-pencil', 'blue-case'], candidates: ['green-pencil', 'green-case', 'blue-pencil'], pairs: [['orange-pencil', 'green-pencil'], ['blue-case', 'green-case']] },
];
const levels = rounds.map(({ queue, candidates, pairs }, i) => ({
  queue, pairs, speed: 360 + 14 * i, drift: 5 + 4 * i, targetWidth: 200, targetHeight: 128,
  targets: candidates.map((value, j) => ({ value, x: [405, 640, 875][j] })),
}));
K.ready({ title: '给样品找同类' });
K.game(K.gameTemplates.magnetMarbles({
  levels, voiceLead: true,
  cues: levels.map((_, i) => ({ goal: 'goal-' + (i + 1), hint: 'hint', hint2: 'help', praise: 'praise' })),
  art: {
    icons: {
      'blue-pencil': '__IMG:blue-pencil__',
      'orange-pencil': '__IMG:orange-pencil__',
      'green-pencil': '__IMG:green-pencil__',
      'blue-case': '__IMG:blue-case__',
      'orange-case': '__IMG:orange-case__',
      'green-case': '__IMG:green-case__',
    },
  },
}));
