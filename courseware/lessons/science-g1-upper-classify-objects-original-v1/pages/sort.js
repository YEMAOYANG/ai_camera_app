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
K.game(K.gameTemplates.sortingDepot({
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
