const pictures = {
  'char-field': '__IMG:glyph-field__',
  'char-grain': '__IMG:glyph-grain__',
  'char-water': '__IMG:glyph-water__',
  'char-fire': '__IMG:glyph-fire__',
  field: '__IMG:field__',
  grain: '__IMG:grain__',
  water: '__IMG:water__',
  fire: '__IMG:fire__',
};
const hints = [
  '先听现在是拿牌，还是送到对岸。',
  '看亮起来的站，等路空了再走。',
];

const routes = [
  {
    pickup: [['char-field', 3], ['char-grain', 6]],
    drop: [['field', 2], ['grain', 6]],
    orders: [['char-field', 'field']],
    lanes: [{ row: 2, speed: 0.7, spacing: 5.9, phase: 0.4 }],
    step: 0.35, hints,
  },
  {
    pickup: [['char-water', 3], ['char-grain', 6], ['char-field', 1]],
    drop: [['water', 5], ['grain', 2], ['field', 7]],
    orders: [['char-water', 'water'], ['char-grain', 'grain']],
    lanes: [
      { row: 1, speed: -1.12, spacing: 5.1, phase: 1.3 },
      { row: 3, speed: 1.29, spacing: 5.2, phase: 0.9 },
    ],
    step: 0.28, hints,
  },
  {
    pickup: [['char-fire', 3], ['char-water', 6], ['char-grain', 1]],
    drop: [['fire', 5], ['water', 2], ['grain', 7]],
    orders: [['char-fire', 'fire'], ['char-water', 'water'], ['char-grain', 'grain']],
    lanes: [
      { row: 1, speed: -1.26, spacing: 4.8, phase: 0.7 },
      { row: 2, speed: 1.42, spacing: 4.8, phase: 1.3 },
      { row: 3, speed: -1.53, spacing: 4.7, phase: 1.8 },
    ],
    step: 0.24, hints,
  },
];
const goals = [
  ['pick-field', 'send-field'],
  ['pick-water', 'send-water', 'pick-grain', 'send-grain'],
  ['pick-fire', 'send-fire', 'pick-water', 'send-water', 'pick-grain', 'send-grain'],
];
const cues = goals.map(steps => ({
  goal: steps[0],
  steps,
  hint: 'route-hint',
  hint2: 'route-help',
  praise: 'route-praise',
}));

K.ready({ title: '给自然展台送字牌', sub: '听老师说，先拿牌，过路后再交给图站。' });
const trail = K.gameTemplates.listenDelivery({
  levels: routes,
  cues,
  voiceLead: true,
  stepVoiceLead: true,
  art: { icons: pictures, sticker: '__IMG:grain__' },
  doneText: '自然展台都收到对应的字牌了。',
});
trail.onState = (_game, state) => {
  if (state.pause === false) {
    for (const anchor of K.$$('.teach-hl', K.stage())) anchor.classList.remove('teach-hl');
  }
};
K.game(trail);
