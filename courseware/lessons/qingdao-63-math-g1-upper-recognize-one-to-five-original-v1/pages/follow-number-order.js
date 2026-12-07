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


// Magnify only values present in the current world. This view has no hit area.
const stockDraw = activity.draw;
let lastSignature = '';
activity.draw = (game, canvas) => {
  stockDraw(game, canvas);
  const rail = document.getElementById('reading-rail');
  const {w, level} = game.data;
  const active = w && level && ['play', 'between', 'end'].includes(game.state)
    && innerWidth <= 640 && innerHeight <= 360;
  rail.hidden = !active;
  if (!active) return;
  const frame = game.canvas.getBoundingClientRect();
  const marks = [];
  function addMark(value, x, y, below, points, earned) {
    if (value == null) return;
    const left = Math.round(frame.left + x * frame.width / 1280);
    const top = Math.round(frame.top + y * frame.height / 720 + (below ? 8 : -43));
    marks.push({value, left, top, points, earned});
  }
  level.platforms.forEach(([x, y, width, id]) => {
    if (id === 'start' && level.startLabel == null) return;
    addMark(id === 'start' ? level.startLabel : id, x + width / 2, y < 400 ? y - 96 : y,
      true, false, w.checkpoint[3] === id && w.i > 0);
  });
  const signature = JSON.stringify(marks);
  if (signature === lastSignature) return;
  lastSignature = signature;
  rail.replaceChildren(...marks.map(({value, left, top, points, earned}) => {
    const mark = document.createElement('output');
    mark.textContent = value;
    mark.style.left = left + 'px';
    mark.style.top = top + 'px';
    if (points) mark.className = 'points';
    if (earned) mark.dataset.earned = '';
    return mark;
  }));
};
K.game(activity);
