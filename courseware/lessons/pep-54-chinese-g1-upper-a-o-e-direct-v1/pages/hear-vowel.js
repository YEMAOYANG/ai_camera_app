const title = '泡泡艇听口形';
const sub = '先听，再让泡泡碰到对应的口形图。';
const levels = [
  {
    rounds: [
      { target: 'a-natural', cards: ['a-natural', 'o-natural'] },
      { target: 'o-natural', cards: ['o-natural', 'a-natural'] },
    ],
    drift: 18, pace: 0.72, tolerance: 61,
  },
  {
    rounds: [
      { target: 'e-natural', cards: ['o-natural', 'a-natural', 'e-natural'] },
      { target: 'o-natural', cards: ['e-natural', 'o-natural', 'a-natural'] },
    ],
    drift: 35, pace: 1.02, tolerance: 56,
  },
  {
    rounds: [
      { target: 'o-natural', cards: ['o-natural', 'e-natural', 'a-natural'] },
      { target: 'e-natural', cards: ['a-natural', 'e-natural', 'o-natural'] },
      { target: 'a-natural', cards: ['e-natural', 'o-natural', 'a-natural'] },
    ],
    drift: 51, pace: 1.42, tolerance: 49,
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
    backdrop: '__IMG:boat-backdrop__',
    frames: ['__IMG:boat-frame__', '__IMG:boat-pop__'],
    sticker: '__IMG:boat-reward__',
    icons: {
      'a-natural': '__IMG:mouth-a__',
      'o-natural': '__IMG:mouth-o__',
      'e-natural': '__IMG:mouth-e__',
    },
  },
}));
