const title = '给气球站送路线牌';
const sub = '听一声，挑对路线牌，再送到亮起的站。';
const levels = [
  {
    pickup: [['dip', 3], ['rise', 6]],
    drop: [['balloon', 2], ['kite', 6]],
    orders: [['dip', 'balloon']],
    lanes: [{ row: 2, speed: 0.72, spacing: 5.8, phase: 0.4 }],
    step: 0.35,
  },
  {
    pickup: [['rise', 5], ['dip', 1], ['fall', 7]],
    drop: [['balloon', 6], ['kite', 2]],
    orders: [['rise', 'balloon'], ['fall', 'balloon']],
    lanes: [
      { row: 1, speed: -1.0, spacing: 5.0, phase: 0.8 },
      { row: 3, speed: 1.1, spacing: 5.0, phase: 0.4 },
    ],
    step: 0.29,
  },
  {
    pickup: [['flat', 3], ['fall', 7], ['dip', 1]],
    drop: [['balloon', 4], ['kite', 7], ['cloud', 1]],
    orders: [['flat', 'balloon'], ['dip', 'balloon'], ['fall', 'balloon']],
    lanes: [
      { row: 1, speed: -1.2, spacing: 5.1, phase: 0.5 },
      { row: 2, speed: 1.1, spacing: 4.8, phase: 0.7 },
      { row: 3, speed: -1.4, spacing: 5.2, phase: 0.2 },
    ],
    step: 0.25,
  },
];
const soundForRoute = {
  dip: 'e-tone-3',
  rise: 'a-tone-2',
  fall: 'a-tone-4',
  flat: 'o-tone-1',
};
const cues = levels.map(({ orders }) => ({
  goal: soundForRoute[orders[0][0]],
  steps: orders.flatMap(([route]) => [soundForRoute[route], 'tone-deliver']),
  hint: 'tone-hint',
  hint2: 'tone-help',
  praise: 'tone-praise',
}));
K.ready({ title, sub });
K.game(K.gameTemplates.listenDelivery({
  title, sub, levels, cues, voiceLead: true, stepVoiceLead: true,
  art: {
    sticker: '__IMG:boat-reward__',
    icons: {
      dip: '__IMG:tone-dip__', rise: '__IMG:tone-rise__',
      fall: '__IMG:tone-fall__', flat: '__IMG:tone-flat__',
      balloon: '__IMG:balloon-station__', kite: '__IMG:kite-station__',
      cloud: '__IMG:cloud-station__',
    },
  },
}));
