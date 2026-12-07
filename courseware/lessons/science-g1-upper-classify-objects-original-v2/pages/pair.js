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
const config = {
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
};
const widget = K.gameTemplates.magnetMarbles(config);
const evidence = document.getElementById('activity-evidence');
document.body.append(evidence);
function activeEvidence(runtime) {
  const { level, w } = runtime.data;
  if (!level || !w) return [];
  if (runtime.state === 'between' && w.locked && w.i > 0) {
    return [['本次样品', [level.queue[w.i - 1]]], ['已配对', [w.locked.value]]];
  }
  const current = level.queue[w.i];
  return [...(current ? [['当前样品', [current]]] : []),
    ['候选', w.targets.filter(target => !target.used).map(target => target.value)]];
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
