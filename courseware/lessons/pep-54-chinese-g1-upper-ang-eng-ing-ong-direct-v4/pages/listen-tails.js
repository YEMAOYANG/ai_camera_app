const title = '泡泡艇听鼻尾';
const sub = '先听完整的一声，再找相配的韵母牌。';
const levels = [
  {
    rounds: [
      { target: 'contrast-front', cards: ['contrast-front', 'contrast-back'] },
      { target: 'contrast-back', cards: ['contrast-back', 'contrast-front'] },
    ],
    drift: 18, pace: 0.7, tolerance: 61,
  },
  {
    rounds: [
      { target: 'final-eng', cards: ['final-eng', 'final-ing'] },
      { target: 'final-ing', cards: ['final-eng', 'final-ing'] },
    ],
    drift: 33, pace: 0.96, tolerance: 56,
  },
  {
    rounds: [
      { target: 'final-ong', cards: ['final-ong', 'final-ang', 'final-eng'] },
      { target: 'final-ang', cards: ['final-ong', 'final-eng', 'final-ang'] },
      { target: 'final-eng', cards: ['final-ang', 'final-ong', 'final-eng'] },
    ],
    drift: 42, pace: 1.21, tolerance: 51,
  },
];
const cues = levels.map(({ rounds }) => ({
  goal: rounds[0].target,
  steps: rounds.map(({ target }) => target),
  hint: 'goal-help', hint2: 'retry-help', praise: 'praise-help',
}));
K.ready({ title, sub });
const config = {
  title, sub, levels, cues, voiceLead: true, stepVoiceLead: true,
  art: { icons: {
    'contrast-front': '__IMG:an__', 'contrast-back': '__IMG:ang__',
    'final-ang': '__IMG:ang__', 'final-eng': '__IMG:eng__',
    'final-ing': '__IMG:ing__', 'final-ong': '__IMG:ong__',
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
  const round = level.rounds[world.round];
  const cards = (round?.cards ?? []).map((sound, index) => {
    const gap = round.cards.length === 2 ? 310 : 238;
    const center = 640 + (index - (round.cards.length - 1) / 2) * gap;
    const drift = Math.sin(world.t * level.pace + index * 1.48 + world.round * .9) * level.drift;
    return {id: 'card-' + index, src: config.art.icons[sound], x: center + drift, y: 250};
  });
  return [cards, []];
}

const activity = K.gameTemplates.wordBubbles(config);
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w: world, level} = game.data;
  if (world && level) compactReadingRail(game, readingRows(world, level));
};
K.game(activity);
