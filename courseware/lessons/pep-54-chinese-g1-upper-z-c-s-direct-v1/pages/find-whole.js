const title = '给整音牌找同一个开头';
const sub = '找开头字形相同的牌，再把整张牌读出来。';
const pairs = [['z', 'zi'], ['c', 'ci'], ['s', 'si']];
const rows = [
  { order: ['si', 'zi', 'ci'], queue: ['z'], speed: 418, drift: 0 },
  { order: ['ci', 'si', 'zi'], queue: ['c', 's'], speed: 452, drift: 9 },
  { order: ['zi', 'ci', 'si'], queue: ['s', 'z', 'c'], speed: 484, drift: 14 },
];
const levels = rows.map(({ order, queue, speed, drift }) => ({
  targets: order.map((value, index) => ({ x: 380 + 260 * index, value })),
  queue, pairs, speed, drift, targetWidth: 152, targetHeight: 114,
}));
const cue = { goal: 'pair-goal', hint: 'pair-hint', hint2: 'pair-help', praise: 'pair-praise' };
K.ready({ title, sub });
K.game(K.gameTemplates.magnetMarbles({
  levels, cues: levels.map(() => cue), voiceLead: true,
  art: {
    icons: {
      z: '__IMG:glyph-z__', c: '__IMG:glyph-c__', s: '__IMG:glyph-s__',
      zi: '__IMG:whole-zi__', ci: '__IMG:whole-ci__', si: '__IMG:whole-si__',
    },
  },
}));
