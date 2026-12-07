const trials = [
  { sample: 'box', shots: [1, 0], range: 88, rate: 0.55, aperture: 155 },
  { sample: 'eraser', shots: [0, 1], range: 98, rate: 0.69, aperture: 149 },
  { sample: 'case', shots: [1, 0], range: 137, rate: 0.83, aperture: 140 },
];
const levelFor = ({ sample, ...level }) => ({
  ...level,
  photoViews: { top: sample + '-top', side: sample + '-side' },
});
const instructions = {
  goal: 'photo-goal', hint: 'photo-hint', hint2: 'photo-help', praise: 'photo-praise',
};
K.ready({ title: '把同一物体的两个样子留下来' });
K.game(K.gameTemplates.shutterScout({
  voiceLead: true,
  stepVoiceLead: true,
  levels: trials.map(levelFor),
  cues: trials.map(({ shots }) => ({
    ...instructions, steps: shots.map(shot => shot === 1 ? 'photo-top' : 'photo-side'),
  })),
  art: {
    icons: {
      'box-top': '__IMG:box-top__', 'box-side': '__IMG:box-side__',
      'eraser-top': '__IMG:eraser-top__', 'eraser-side': '__IMG:eraser-side__',
      'case-top': '__IMG:case-top__', 'case-side': '__IMG:case-side__',
    },
  },
  observation: {
    sceneId: 'scene-feature-photo',
    trials: {
      'compare-views': {
        top: trials.map(({ sample }) => sample + '-top'),
        side: trials.map(({ sample }) => sample + '-side'),
      },
    },
  },
}));
