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
const config = {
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
};
const widget = K.gameTemplates.shutterScout(config);
const evidence = document.getElementById('activity-evidence');
document.body.append(evidence);
function activeEvidence(runtime) {
  const { level, w } = runtime.data;
  if (!level || !w) return [];
  const plan = level.shots[w.photos.length];
  const current = plan === undefined ? [] : [level.photoViews[plan === 1 ? 'top' : 'side']];
  return [...(current.length ? [['取景提示', current]] : []),
    ...(w.photos.length ? [['已拍到', w.photos.map(photo => photo.view)]] : [])];
}

let lastFrame = '';
const draw = widget.draw;
widget.draw = (runtime, context) => {
  draw(runtime, context);
  const bounds = runtime.canvas.getBoundingClientRect();
  const rows = activeEvidence(runtime);
  const above = bounds.top >= 32;
  const below = bounds.bottom + 32 <= innerHeight;
  evidence.hidden = !['play', 'between'].includes(runtime.state) || (!above && !below) || rows.length === 0;
  if (evidence.hidden) return;
  evidence.style.left = bounds.left + 'px';
  evidence.style.top = (above ? bounds.top - 32 : bounds.bottom) + 'px';
  const signature = JSON.stringify(rows);
  if (signature === lastFrame) return;
  lastFrame = signature;
  evidence.replaceChildren(...rows.map(([label, keys]) => {
    const group = document.createElement('div');
    group.append(label);
    for (const key of keys) {
      const image = new Image();
      image.alt = '';
      image.src = config.art.icons[key];
      group.append(image);
    }
    return group;
  }));
};
K.game(widget);
