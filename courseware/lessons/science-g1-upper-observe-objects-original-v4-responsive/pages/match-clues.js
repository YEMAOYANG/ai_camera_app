const rounds = [
  {items: ['pink-eraser', 'orange-eraser', 'blue-box'], queue: ['orange-eraser'], positions: [328, 507, 884], drift: 4},
  {items: ['orange-eraser', 'blue-box', 'blue-pencil'], queue: ['blue-pencil', 'blue-box'], drift: 10},
  {items: ['pink-marker', 'blue-box', 'green-pouch'], queue: ['green-pouch', 'blue-box'], drift: 17},
];

const clues = {
  'orange-eraser': 'erasure',
  'blue-pencil': 'pencil',
  'green-pouch': 'pouch',
  'blue-box': 'box',
};
const icons = {
  'orange-eraser': '__IMG:orange-eraser__',
  'blue-pencil': '__IMG:blue-pencil__',
  'green-pouch': '__IMG:green-pouch__',
  'blue-box': '__IMG:blue-box__',
  'pink-eraser': '__IMG:pink-eraser__',
  'pink-marker': '__IMG:pink-marker__',
};

const levels = rounds.map(({items, queue, drift, positions = [390, 640, 890]}) => ({
  queue, drift, speed: 370, targetWidth: 182, targetHeight: 120,
  matches: (goal, target) => goal === target,
  targets: items.map((value, index) => ({value, x: positions[index]})),
}));
const cues = rounds.map(({queue}) => ({
  goal: clues[queue[0]],
  steps: queue.map(value => clues[value]),
  hint: 'recheck',
  hint2: 'help',
  praise: 'pass',
}));

const title = '把两条线索配在一起';
K.ready({title, sub: '听两条线索。用箭头瞄准同一件文具，再发射。'});
K.game(K.gameTemplates.magnetMarbles({
  title, levels, cues, voiceLead: true, stepVoiceLead: true,
  art: {icons},
}));
