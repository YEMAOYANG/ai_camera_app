const title = '给带调音牌找韵尾';
const sub = '看完整音节，左右对准同韵的牌。';
const pairs = [['gang1', 'ang'], ['ping2', 'ing'], ['deng1', 'eng'], ['zhong1', 'ong']];
const rows = [
  { order: ['ing', 'ang', 'eng'], queue: ['gang1'], speed: 416, drift: 0 },
  { order: ['eng', 'ong', 'ing'], queue: ['ping2', 'deng1'], speed: 450, drift: 9 },
  { order: ['ang', 'eng', 'ong', 'ing'], queue: ['zhong1', 'gang1', 'ping2'], speed: 482, drift: 14 },
];
const levels = rows.map(({ order, queue, speed, drift }) => ({
  targets: order.map((value, i) => ({ x: order.length === 4 ? 350 + 190 * i : 380 + 260 * i, value })),
  queue, pairs, speed, drift, targetWidth: 144, targetHeight: 108,
}));
const cue = { goal: 'goal-help', hint: 'goal-help', hint2: 'retry-help', praise: 'praise-help' };
K.ready({ title, sub });
K.game(K.gameTemplates.magnetMarbles({
  levels, cues: levels.map(() => cue), voiceLead: true,
  art: { icons: {
    gang1: '__IMG:gang1__', ping2: '__IMG:ping2__', deng1: '__IMG:deng1__', zhong1: '__IMG:zhong1__',
    ang: '__IMG:ang__', eng: '__IMG:eng__', ing: '__IMG:ing__', ong: '__IMG:ong__',
  } },
}));
