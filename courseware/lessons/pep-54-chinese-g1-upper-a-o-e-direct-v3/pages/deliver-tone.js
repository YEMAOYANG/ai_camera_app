const title = '给气球站送路线牌';
const sub = '听一声，挑对路线牌，再送到亮起的站。';
const levels = [
  {
    pickup: [['dip', 3], ['rise', 6]],
    drop: [['balloon', 2], ['kite', 6]],
    orders: [['dip', 'balloon']],
    lanes: [{ row: 2, speed: 0.72, spacing: 5.8, phase: 0.4 }],
    step: 0.35,
  },
  {
    pickup: [['rise', 5], ['dip', 1], ['fall', 7]],
    drop: [['balloon', 6], ['kite', 2]],
    orders: [['rise', 'balloon'], ['fall', 'balloon']],
    lanes: [
      { row: 1, speed: -1.0, spacing: 5.0, phase: 0.8 },
      { row: 3, speed: 1.1, spacing: 5.0, phase: 0.4 },
    ],
    step: 0.29,
  },
  {
    pickup: [['flat', 3], ['fall', 7], ['dip', 1]],
    drop: [['balloon', 4], ['kite', 7], ['cloud', 1]],
    orders: [['flat', 'balloon'], ['dip', 'balloon'], ['fall', 'balloon']],
    lanes: [
      { row: 1, speed: -1.2, spacing: 5.1, phase: 0.5 },
      { row: 2, speed: 1.1, spacing: 4.8, phase: 0.7 },
      { row: 3, speed: -1.4, spacing: 5.2, phase: 0.2 },
    ],
    step: 0.25,
  },
];
const soundForRoute = {
  dip: 'e-tone-3',
  rise: 'a-tone-2',
  fall: 'a-tone-4',
  flat: 'o-tone-1',
};
const cues = levels.map(({ orders }) => ({
  goal: soundForRoute[orders[0][0]],
  steps: orders.flatMap(([route]) => [soundForRoute[route], 'tone-deliver']),
  hint: 'tone-hint',
  hint2: 'tone-help',
  praise: 'tone-praise',
}));
K.ready({ title, sub });
const config = {
  title, sub, levels, cues, voiceLead: true, stepVoiceLead: true,
  art: {
    sticker: '__IMG:boat-reward__',
    icons: {
      dip: '__IMG:tone-dip__', rise: '__IMG:tone-rise__',
      fall: '__IMG:tone-fall__', flat: '__IMG:tone-flat__',
      balloon: '__IMG:balloon-station__', kite: '__IMG:kite-station__',
      cloud: '__IMG:cloud-station__',
    },
  },
};

// Project registered art from the current board without adding input or scoring.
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
      const id = 'aoe-rail-' + card.id;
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
function readingRows(world) {
  const project = (stations, y, role) => [...stations]
    .sort((left, right) => left[1] - right[1])
    .map(([token, column]) => ({id: role + '-' + token,
      src: config.art.icons[token], x: 253 + (column + .5) * 86, y}));
  return [project(world.recipients, 192, 'recipient'), project(world.goods, 536, 'route')];
}

const activity = K.gameTemplates.listenDelivery(config);
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w: world, level} = game.data;
  if (world && level) compactReadingRail(game, readingRows(world, level));
};
K.game(activity);
