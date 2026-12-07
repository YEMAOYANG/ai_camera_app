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
const art = { backdrop: '__IMG:village-game-backdrop__', frames: ['__IMG:village-marble-frame__'], sticker: '__IMG:village-pair-sticker__', icons: {
  'count-3': '__IMG:count-3__', 'count-5': '__IMG:count-5__', 'count-6': '__IMG:count-6__',
  'count-7': '__IMG:count-7__', 'count-8': '__IMG:count-8__', 'count-9': '__IMG:count-9__',
  'count-10': '__IMG:count-10__', 'digit-3': '__IMG:digit-3__', 'digit-4': '__IMG:digit-4__',
  'digit-5': '__IMG:digit-5__', 'digit-6': '__IMG:digit-6__', 'digit-7': '__IMG:digit-7__',
  'digit-8': '__IMG:digit-8__', 'digit-9': '__IMG:digit-9__', 'digit-10': '__IMG:digit-10__',
}};
const cue = { goal: 'goal', hint: 'hint', hint2: 'retry', praise: 'praise' };
K.ready({title, sub: subtitle});

const config = {levels, cues: levels.map(() => cue), voiceLead: true, art};
function compactReadingRail(game, rows) {
  let rail = document.querySelector('.phonics-compact-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'phonics-compact-rail';
    rail.setAttribute('aria-hidden', 'true');
    rail.setAttribute('data-semantic-diagram', 'quantity-number');
    rail.append(document.createElement('canvas'));
    document.body.append(rail);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth;
  const height = window.innerHeight;
  const visible = width <= 640 && height <= 360 && frame.width > 160
    && game.state === 'play';
  rail.hidden = !visible;
  if (!visible) return;

  const wire = rail.firstElementChild;
  if (wire.width !== width || wire.height !== height) {
    wire.width = width;
    wire.height = height;
  }
  const context = wire.getContext('2d');
  context.clearRect(0, 0, width, height);
  const active = new Set();
  const size = 48;
  const gap = 6;
  for (const [row, cards] of rows.entries()) {
    const start = Math.round(frame.left + (frame.width - cards.length * size
      - (cards.length - 1) * gap) / 2);
    const top = row === 0 ? 2 : height - 54;
    for (const [index, card] of cards.entries()) {
      const id = 'village-rail-' + card.id;
      active.add(id);
      let picture = document.getElementById(id);
      if (!picture) {
        picture = document.createElement('img');
        picture.id = id;
        picture.alt = '';
        rail.append(picture);
      }
      if (picture.getAttribute('src') !== card.src) picture.src = card.src;
      picture.classList.toggle('quantity-token', row === 1);
      const x = start + index * (size + gap);
      Object.assign(picture.style, {left: (row === 0 ? x : x - 16) + 'px', top: top + 'px'});
      const boardX = frame.left + card.x * frame.width / 1280;
      const boardY = frame.top + card.y * frame.height / 720;
      context.strokeStyle = '#576a54';
      context.beginPath();
      context.moveTo(x + size / 2, row === 0 ? top + size : top);
      context.lineTo(boardX, boardY);
      context.stroke();
    }
  }
  for (const picture of rail.querySelectorAll('img')) if (!active.has(picture.id)) picture.remove();
}

function readingRows(world, level) {
  const options = world.targets.filter(target => !target.used).map(target => ({
    id: target.value, src: art.icons[target.value],
    x: target.x + Math.sin(world.time * 2.4 + target.x * .019) * level.drift, y: 229,
  }));
  const symbol = level.queue[world.i];
  const token = symbol && world.delay <= 0 ? [{
    id: 'quantity', src: art.icons[symbol], x: world.x, y: world.y,
  }] : [];
  return [options, token];
}

const activity = K.gameTemplates.magnetMarbles(config);
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w: world, level} = game.data;
  if (world && level) compactReadingRail(game, readingRows(world, level));
};
K.game(activity);
