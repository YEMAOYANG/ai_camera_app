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
const config = {
  levels, cues: levels.map(() => cue), voiceLead: true,
  art: { icons: {
    gang1: '__IMG:gang1__', ping2: '__IMG:ping2__', deng1: '__IMG:deng1__', zhong1: '__IMG:zhong1__',
    ang: '__IMG:ang__', eng: '__IMG:eng__', ing: '__IMG:ing__', ong: '__IMG:ong__',
  } },
};

function compactReadingRail(game, rows) {
  let rail = document.querySelector('.phonics-compact-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'phonics-compact-rail';
    rail.setAttribute('aria-hidden', 'true');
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
    const top = row === 0 ? 2 : height - size - 2;
    for (const [index, card] of cards.entries()) {
      const id = 'ang-rail-' + card.id;
      active.add(id);
      let picture = document.getElementById(id);
      if (!picture) {
        picture = document.createElement('img');
        picture.id = id;
        picture.alt = '';
        rail.append(picture);
      }
      if (picture.getAttribute('src') !== card.src) picture.src = card.src;
      picture.classList.toggle('earned', Boolean(card.earned));
      const x = start + index * (size + gap);
      Object.assign(picture.style, {left: x + 'px', top: top + 'px'});
      const boardX = frame.left + card.x * frame.width / 1280;
      const boardY = frame.top + card.y * frame.height / 720;
      context.strokeStyle = card.earned ? '#155f45' : '#576a54';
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
    id: 'option-' + target.value, src: config.art.icons[target.value],
    x: target.x + Math.sin(world.time * 2.4 + target.x * .019) * level.drift, y: 229,
  }));
  const symbol = level.queue[world.i];
  const marble = symbol && world.delay <= 0 ? [{id: 'marble', src: config.art.icons[symbol],
    x: world.x, y: world.y}] : [];
  return [options, marble];
}

const activity = K.gameTemplates.magnetMarbles(config);
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w: world, level} = game.data;
  if (world && level) compactReadingRail(game, readingRows(world, level));
};
K.game(activity);
