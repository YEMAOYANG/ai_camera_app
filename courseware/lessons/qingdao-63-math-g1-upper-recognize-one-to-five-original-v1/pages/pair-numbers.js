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
  level.targets.forEach((target, index) => {
    const current = w.targets[index];
    if (current.used && current !== w.locked) return;
    const x = target.x + Math.sin(w.time * 2.4 + target.x * .019) * level.drift;
    const count = Number(current.value.split('-')[1]);
    const dots = '•'.repeat(Math.min(count, 3)) + (count > 3 ? '\n' + '•'.repeat(count - 3) : '');
    addMark(dots, x, 229, false, true, current.used);
  });
  if (w.locked) addMark(level.queue[w.i - 1], w.i < level.queue.length ? 420 : 640, 534, true, false, true);
  if (!w.air && w.delay <= 0) addMark(level.queue[w.i], w.locked ? 735 : 640, 534, true, false, false);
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
