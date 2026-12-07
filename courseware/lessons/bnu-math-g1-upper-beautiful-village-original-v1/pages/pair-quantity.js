const title = '把数量送到数字牌';
const subtitle = '每块标记数一次，瞄准能表示总数的牌。';
const rows = [
  { counts: [4, 3, 5], queue: [3, 5], speed: 404, drift: 0 },
  { counts: [6, 7, 5], queue: [6, 7], speed: 432, drift: 8 },
  { counts: [8, 9, 10], queue: [9, 10, 8], speed: 464, drift: 14 },
];
const levels = rows.map(({counts, queue, speed, drift}) => ({
  targets: counts.map((count, index) => ({ x: 360 + 280 * index, value: 'digit-' + count })),
  queue: queue.map(count => 'count-' + count),
  pairs: counts.map(count => ['count-' + count, 'digit-' + count]),
  targetWidth: 160, targetHeight: 114, speed, drift,
}));
const art = { icons: {
  'count-3': '__IMG:count-3__', 'count-5': '__IMG:count-5__', 'count-6': '__IMG:count-6__',
  'count-7': '__IMG:count-7__', 'count-8': '__IMG:count-8__', 'count-9': '__IMG:count-9__',
  'count-10': '__IMG:count-10__', 'digit-3': '__IMG:digit-3__', 'digit-4': '__IMG:digit-4__',
  'digit-5': '__IMG:digit-5__', 'digit-6': '__IMG:digit-6__', 'digit-7': '__IMG:digit-7__',
  'digit-8': '__IMG:digit-8__', 'digit-9': '__IMG:digit-9__', 'digit-10': '__IMG:digit-10__',
}};
const cue = { goal: 'goal', hint: 'hint', hint2: 'retry', praise: 'praise' };
K.ready({title, sub: subtitle});
K.game(K.gameTemplates.magnetMarbles({levels, cues: levels.map(() => cue), voiceLead: true, art}));
