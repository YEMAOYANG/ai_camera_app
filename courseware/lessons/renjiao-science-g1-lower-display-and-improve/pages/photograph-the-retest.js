const stations = [
  { name: 'before', rate: .56, range: 104, aperture: 152, shots: [1, 0] },
  { name: 'after', rate: .78, range: 160, aperture: 124, shots: [1, 0, 1] },
  { name: 'repeat', rate: 1.02, range: 215, aperture: 106, shots: [0, 1, 0, 1] },
];
const title = '同样装入，再拍两种角度';
const picture = (station, angle) => station + '-' + angle;
const pictures = {
  'before-top': '__IMG:before-top__', 'before-side': '__IMG:before-side__',
  'after-top': '__IMG:after-top__', 'after-side': '__IMG:after-side__',
  'repeat-top': '__IMG:repeat-top__', 'repeat-side': '__IMG:repeat-side__',
};
const hints = ['把整个模型画面框进去。', '等它转成上面小样要求的角度。'];

K.ready({ title, sub: '用同样的用品试一试，再比两对照片。' });
K.game(K.gameTemplates.shutterScout({
  title,
  doneText: '同样装入的改前、改后照片已经留好。',
  voiceLead: true,
  stepVoiceLead: true,
  art: { backdrop: '__IMG:bench__', sticker: '__IMG:notice-sticker__', icons: pictures },
  levels: stations.map(({ name, ...motion }) => ({
    ...motion, hints, photoViews: { top: picture(name, 'top'), side: picture(name, 'side') },
  })),
  cues: stations.map(({ name, shots }) => ({
    goal: 'photo-' + name, hint: 'photo-hint', hint2: 'photo-help', praise: 'photo-praise',
    steps: shots.map(shot => shot ? 'photo-top' : 'photo-side'),
  })),
  observation: {
    sceneId: 'scene-photograph-the-retest',
    trials: { 'same-load': {
      top: stations.map(({ name }) => picture(name, 'top')),
      side: stations.map(({ name }) => picture(name, 'side')),
    } },
  },
}));
