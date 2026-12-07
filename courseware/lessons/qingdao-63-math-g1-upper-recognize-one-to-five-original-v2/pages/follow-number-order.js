const levels = [
  {route: [1, 2, 3], speed: 281, prompt: null,
    platforms: [[70, 479, 135, 'start'], [160, 353, 78, 5], [255, 479, 112, 1], [433, 474, 114, 2], [609, 479, 110, 3], [792, 463, 108, 4]]},
  {route: [2, 3, 4, 5], speed: 292, prompt: null, startLabel: 1,
    platforms: [[70, 479, 135, 'start'], [171, 362, 80, 1], [249, 479, 112, 2], [432, 468, 114, 3], [614, 480, 110, 4], [802, 455, 112, 5]]},
  {route: [1, 2, 3, 4, 5], speed: 303, prompt: null,
    platforms: [[70, 484, 135, 'start'], [242, 470, 113, 1], [421, 484, 114, 2], [603, 470, 111, 3], [786, 488, 112, 4], [965, 474, 107, 5]]}
];
const art = {
  backdrop: '__IMG:hop-background__',
  frames: ['__IMG:hop-idle__', '__IMG:hop-run__', '__IMG:hop-jump__'],
  icons: {1: '__IMG:digit-1__', 2: '__IMG:digit-2__', 3: '__IMG:digit-3__', 4: '__IMG:digit-4__', 5: '__IMG:digit-5__'}
};
const cues = levels.map((level, index) => ({
  goal: index === 1 ? 'order-after-one' : 'order-from-one',
  hint: 'order-hint', hint2: 'order-retry', praise: 'order-done'
}));
K.ready({title: '按顺序跳', sub: '想下一个数，再跑近并跳到它的台面。'});
const activity = K.gameTemplates.platformHop({levels, art, cues, voiceLead: true});


// Each numeral replaces the tiny stock label at the corresponding platform.
// Placement uses the real route geometry, while advancement remains stock.
activity.drawTop = (game, ctx) => {
  const {w, level} = game.data;
  if (!w || !level || !['play', 'between'].includes(game.state)) return;
  ctx.save();
  level.platforms.forEach(([x, y, width, id]) => {
    const value = id === 'start' ? level.startLabel : id;
    if (value == null) return;
    const center = x + width / 2;
    const labelY = y + 60;
    const labelWidth = Math.max(100, width + 8);
    ctx.beginPath();
    ctx.roundRect(center - labelWidth / 2, y + 4, labelWidth, 106, 13);
    ctx.fillStyle = '#fff6db';
    ctx.fill();
    ctx.strokeStyle = w.i > 0 && w.checkpoint[3] === id ? '#a85825' : '#386659';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.font = '700 92px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#20484d';
    ctx.fillText(String(value), center, labelY);
  });
  ctx.restore();
};
K.game(activity);
