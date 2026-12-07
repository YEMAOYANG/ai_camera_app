const config = {
  title: '声音吹过气球站',
  sub: '听一听，吹泡泡碰一张路线卡。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:game-backdrop__',
    sticker: '__IMG:game-sticker__',
    frames: ['__IMG:rover-neutral__', '__IMG:rover-move__'],
    icons: {
      i1: '__IMG:contour-flat__', i4: '__IMG:contour-fall__',
      u2: '__IMG:contour-rise__', umlaut3: '__IMG:contour-dip__',
      u3: '__IMG:contour-dip__', umlaut4: '__IMG:contour-fall__',
      umlaut2: '__IMG:contour-rise__',
    },
  },
  levels: [
    {
      rounds: [{target: 'i1', cards: ['i1', 'i4']}, {target: 'i4', cards: ['i1', 'i4']}],
      drift: 18, pace: 0.67, tolerance: 62,
    },
    {
      rounds: [{target: 'u2', cards: ['u2', 'umlaut3', 'i1']}, {target: 'umlaut3', cards: ['i1', 'umlaut3', 'u2']}],
      drift: 35, pace: 1.02, tolerance: 56,
    },
    {
      rounds: [
        {target: 'u3', cards: ['umlaut4', 'u3', 'umlaut2']},
        {target: 'umlaut4', cards: ['umlaut2', 'u3', 'umlaut4']},
        {target: 'umlaut2', cards: ['umlaut2', 'u3', 'i1']},
      ],
      drift: 51, pace: 1.42, tolerance: 49,
    },
  ],
};
config.cues = config.levels.map(({rounds}) => ({
  goal: rounds[0].target,
  steps: rounds.map(({target}) => target),
  hint: 'hint', hint2: 'help', praise: 'praise',
}));

K.ready({title: config.title, sub: config.sub});
// The stock game owns input and scoring. These visual cards project its
// current model onto the space above and below the compact board.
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
    && (game.state === 'play' || game.state === 'between');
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
      const id = 'iuu-rail-' + card.id;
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
const activity = K.gameTemplates.wordBubbles(config);
function contourRailRows(config, world, level) {
  const round = level.rounds[world.round];
  const cards = (round?.cards ?? []).map((sound, index) => {
    const gap = round.cards.length === 2 ? 310 : 238;
    const center = 640 + (index - (round.cards.length - 1) / 2) * gap;
    const drift = Math.sin(world.t * level.pace + index * 1.48 + world.round * .9) * level.drift;
    return {id: 'card-' + index, src: config.art.icons[sound], x: center + drift, y: 250};
  });
  const result = world.caught;
  const caught = result ? [{id: 'caught', src: config.art.icons[result.token],
    x: result.x, y: round ? 357 : 250, earned: true}] : [];
  return [cards, caught];
}
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w: world, level} = game.data;
  if (world && level) compactReadingRail(game, contourRailRows(config, world, level));
};
K.game(activity);
