const title = '泡泡艇听口形';
const sub = '先听，再让泡泡碰到对应的口形图。';
const levels = [
  {
    rounds: [
      { target: 'a-natural', cards: ['a-natural', 'o-natural'] },
      { target: 'o-natural', cards: ['o-natural', 'a-natural'] },
    ],
    drift: 18, pace: 0.72, tolerance: 61,
  },
  {
    rounds: [
      { target: 'e-natural', cards: ['o-natural', 'a-natural', 'e-natural'] },
      { target: 'o-natural', cards: ['e-natural', 'o-natural', 'a-natural'] },
    ],
    drift: 35, pace: 1.02, tolerance: 56,
  },
  {
    rounds: [
      { target: 'o-natural', cards: ['o-natural', 'e-natural', 'a-natural'] },
      { target: 'e-natural', cards: ['a-natural', 'e-natural', 'o-natural'] },
      { target: 'a-natural', cards: ['e-natural', 'o-natural', 'a-natural'] },
    ],
    drift: 51, pace: 1.42, tolerance: 49,
  },
];
const cues = levels.map(({ rounds }) => ({
  goal: rounds[0].target,
  steps: rounds.map(({ target }) => target),
  hint: 'vowel-hint',
  hint2: 'vowel-help',
  praise: 'vowel-praise',
}));
K.ready({ title, sub });
const config = {
  title, sub, levels, cues, voiceLead: true, stepVoiceLead: true,
  art: {
    backdrop: '__IMG:boat-backdrop__',
    frames: ['__IMG:boat-frame__', '__IMG:boat-pop__'],
    sticker: '__IMG:boat-reward__',
    icons: {
      'a-natural': '__IMG:mouth-a__',
      'o-natural': '__IMG:mouth-o__',
      'e-natural': '__IMG:mouth-e__',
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
function readingRows(world, level) {
  const round = level.rounds[world.round];
  const cards = (round?.cards ?? []).map((sound, index) => {
    const gap = round.cards.length === 2 ? 310 : 238;
    const center = 640 + (index - (round.cards.length - 1) / 2) * gap;
    const drift = Math.sin(world.t * level.pace + index * 1.48 + world.round * .9) * level.drift;
    return {id: 'card-' + index, src: config.art.icons[sound], x: center + drift, y: 250};
  });
  const caught = world.caught;
  const result = caught ? [{id: 'caught', src: config.art.icons[caught.token],
    x: caught.x, y: round ? 357 : 250, earned: true}] : [];
  return [cards, result];
}

const activity = K.gameTemplates.wordBubbles(config);
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w: world, level} = game.data;
  if (world && level) compactReadingRail(game, readingRows(world, level));
};
K.game(activity);
