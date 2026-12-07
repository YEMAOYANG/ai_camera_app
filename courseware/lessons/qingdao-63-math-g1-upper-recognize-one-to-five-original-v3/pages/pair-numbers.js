const digitPairs = [1, 2, 3, 4, 5].map(digit => [digit, 'dots-' + digit]);
const makeLevel = (values, anchors, queue, drift) => ({
  targets: values.map((value, index) => ({value: 'dots-' + value, x: anchors[index]})),
  queue,
  pairs: digitPairs,
  targetWidth: 153,
  targetHeight: 118,
  speed: 352,
  drift
});
const levels = [
  makeLevel([1, 3, 2], [465, 640, 815], [3, 2], 0),
  makeLevel([2, 5, 4], [460, 640, 820], [4, 5], 4),
  makeLevel([4, 2, 1, 5], [385, 555, 725, 895], [2, 1, 5], 8)
];
const art = {
  backdrop: '__IMG:marble-background__',
  frames: ['__IMG:marble-sprite__'],
  icons: {
    1: '__IMG:digit-1__', 2: '__IMG:digit-2__', 3: '__IMG:digit-3__',
    4: '__IMG:digit-4__', 5: '__IMG:digit-5__',
    'dots-1': '__IMG:dots-1__', 'dots-2': '__IMG:dots-2__',
    'dots-3': '__IMG:dots-3__', 'dots-4': '__IMG:dots-4__', 'dots-5': '__IMG:dots-5__'
  }
};
const cues = levels.map(() => ({
  goal: 'pair-goal', hint: 'pair-hint', hint2: 'pair-retry', praise: 'pair-done'
}));
K.ready({title: '数字和点卡结对', sub: '看弹珠上的数。数卡上的点，瞄准同样多的一张。'});
const activity = K.gameTemplates.magnetMarbles({levels, art, cues, voiceLead: true});


// Draw readable knowledge tokens over their real game objects, in board coordinates.
// These paint calls add no hit targets, correct-answer indicator, or scoring.
function card(ctx, x, y, width, height, stroke) {
  ctx.fillStyle = '#fff6db';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(x - width / 2, y - height / 2, width, height, 14);
  ctx.fill();
  ctx.stroke();
}
function points(ctx, count, x, y, outline) {
  card(ctx, x, y, 145, 113, outline);
  ctx.fillStyle = '#20484d';
  for (let row = 0; row < Math.ceil(count / 3); row++) {
    const length = Math.min(3, count - row * 3);
    const dotY = count > 3 ? y + (row === 0 ? -25 : 25) : y;
    for (let i = 0; i < length; i++) {
      ctx.beginPath();
      ctx.arc(x + (i - (length - 1) / 2) * 42, dotY, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
function numeral(ctx, value, x, y, size) {
  ctx.font = '700 ' + size + 'px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#20484d';
  ctx.fillText(String(value), x, y + 4);
}
activity.drawTop = (game, ctx) => {
  const {w, level} = game.data;
  if (!w || !level || !['play', 'between'].includes(game.state)) return;
  ctx.save();
  w.targets.forEach(target => {
    if (target.used && target !== w.locked) return;
    const x = target.x + Math.sin(w.time * 2.4 + target.x * .019) * level.drift;
    const count = Number(target.value.slice(5));
    points(ctx, count, x, 229, target.used ? '#a85825' : '#386659');
    if (target === w.locked) {
      ctx.strokeStyle = '#a85825';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x, 285);
      ctx.lineTo(x, 316);
      ctx.stroke();
      card(ctx, x, 366, 110, 100, '#a85825');
      numeral(ctx, level.queue[w.i - 1], x, 366, 93);
    }
  });
  if (w.i < level.queue.length && w.delay <= 0) {
    ctx.fillStyle = '#fff0b0';
    ctx.strokeStyle = '#956733';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w.x, w.y, 59, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    numeral(ctx, level.queue[w.i], w.x, w.y, 96);
  }
  ctx.restore();
};
K.game(activity);
