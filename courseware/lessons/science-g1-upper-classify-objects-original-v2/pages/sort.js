const map = ['########', '#......#', '#S.....#', '#......#', '#......#', '#......#', '########'];
const samples = {
  pencil: 'orange-pencil', case: 'orange-case', blue: 'blue-pencil',
  green: 'green-case', orange: 'orange-case',
};
const rounds = [
  [['blue-pencil', 'pencil'], ['blue-case', 'case']],
  [['orange-pencil', 'orange'], ['green-pencil', 'green'], ['orange-case', 'orange']],
  [['blue-case', 'blue'], ['green-pencil', 'green'], ['blue-pencil', 'blue'], ['green-case', 'green']],
];
const dockOrder = [[1, 0], [0, 2, 1], [0, 2, 1, 3]];
const levels = rounds.map((rows, index) => ({
  map,
  step: [0.37, 0.34, 0.31][index],
  items: rows.map(([token, group], i) => ({ x: 2, y: 2 + i, token, group })),
  docks: dockOrder[index].map((itemIndex, i) => {
    const group = rows[itemIndex][1];
    return { x: 5, y: 2 + i, sample: samples[group], group };
  }),
}));
K.ready({ title: '把文具送到同类处' });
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
const widget = K.gameTemplates.sortingDepot(config);
const evidence = document.getElementById('activity-evidence');
document.body.append(evidence);
function activeEvidence(runtime) {
  const { level, w } = runtime.data;
  if (!level || !w?.state) return [];
  const sampleKeys = [...new Set(level.docks.map(dock => dock.sample))];
  if (runtime.auto && runtime.state === 'between' && runtime.data.progress === 1) {
    const index = w.state.items.findIndex(cell => cell < 0);
    if (index >= 0) {
      const target = -1 - w.state.items[index];
      const dock = level.docks.find(({ x, y }) => y * level.map[0].length + x === target);
      if (dock) return [['已放', [level.items[index].token]], ['样品', [dock.sample]]];
    }
  }
  return [['物品', level.items.map(item => item.token)], ['样品', sampleKeys]];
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
