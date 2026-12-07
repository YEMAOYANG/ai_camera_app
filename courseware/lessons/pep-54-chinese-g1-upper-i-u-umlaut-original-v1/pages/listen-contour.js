const config = {
  title: '声音吹过气球站',
  sub: '听一听，吹泡泡碰一张路线卡。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:game-backdrop__',
    sticker: '__IMG:game-sticker__',
    frames: ['__IMG:rover-neutral__', '__IMG:rover-move__'],
    icons: {
      i1: '__IMG:contour-flat__', i4: '__IMG:contour-fall__',
      u2: '__IMG:contour-rise__', umlaut3: '__IMG:contour-dip__',
      u3: '__IMG:contour-dip__', umlaut4: '__IMG:contour-fall__',
      umlaut2: '__IMG:contour-rise__',
    },
  },
  levels: [
    {
      rounds: [{target: 'i1', cards: ['i1', 'i4']}, {target: 'i4', cards: ['i1', 'i4']}],
      drift: 18, pace: 0.67, tolerance: 62,
    },
    {
      rounds: [{target: 'u2', cards: ['u2', 'umlaut3', 'i1']}, {target: 'umlaut3', cards: ['i1', 'umlaut3', 'u2']}],
      drift: 35, pace: 1.02, tolerance: 56,
    },
    {
      rounds: [
        {target: 'u3', cards: ['umlaut4', 'u3', 'umlaut2']},
        {target: 'umlaut4', cards: ['umlaut2', 'u3', 'umlaut4']},
        {target: 'umlaut2', cards: ['umlaut2', 'u3', 'i1']},
      ],
      drift: 51, pace: 1.42, tolerance: 49,
    },
  ],
};
config.cues = config.levels.map(({rounds}) => ({
  goal: rounds[0].target,
  steps: rounds.map(({target}) => target),
  hint: 'hint', hint2: 'help', praise: 'praise',
}));

K.ready({title: config.title, sub: config.sub});
K.game(K.gameTemplates.wordBubbles(config));
