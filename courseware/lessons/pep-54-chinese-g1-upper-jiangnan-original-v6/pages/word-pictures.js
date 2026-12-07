const config = {
  title: '听词开泡泡艇',
  sub: '先听到哪个词，再在对的画下面吹泡泡。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:game-backdrop__',
    sticker: '__IMG:pond-sticker__',
    frames: ['__IMG:fish-frame__', '__IMG:fish-move__'],
    icons: {
      pick: '__IMG:pick-game-close__', dense: '__IMG:dense-photo__',
      gap: '__IMG:gap-photo__', play: '__IMG:fish-play-photo__'
    },
  },
  levels: [
    {rounds: [{target: 'pick', cards: ['pick', 'dense']}, {target: 'dense', cards: ['pick', 'dense']}],
      drift: 20, pace: .74, tolerance: 62},
    {rounds: [{target: 'gap', cards: ['dense', 'play', 'gap']}, {target: 'play', cards: ['gap', 'play', 'pick']}],
      drift: 39, pace: 1.12, tolerance: 54},
    {rounds: [{target: 'dense', cards: ['pick', 'dense', 'gap']}, {target: 'gap', cards: ['gap', 'pick', 'play']},
      {target: 'pick', cards: ['dense', 'gap', 'pick']}], drift: 55, pace: 1.64, tolerance: 46}
  ],
};
config.cues = config.levels.map(level => ({
  goal: level.rounds[0].target,
  steps: level.rounds.map(round => round.target),
  hint: 'words-hint', hint2: 'words-help', praise: 'words-praise'
}));
K.ready({title: config.title, sub: config.sub});
const activity = K.gameTemplates.wordBubbles(config);
const setup = activity.setup;
activity.setup = game => {
  setup(game);
  game.follow('#jiangnan-bubble-cue', () => ({x: 232, y: 138, w: 820, h: 38}));
};
// The same card and the same board location are projected from the active
// classical game state. This visual layer has no input or scoring handlers.
function compactPictureRail(game, rows) {
  let view = document.querySelector('#jiangnan-compact-pictures');
  if (!view) {
    view = document.createElement('div');
    view.id = 'jiangnan-compact-pictures';
    view.setAttribute('aria-hidden', 'true');
    view.innerHTML = '<canvas></canvas>';
    document.body.append(view);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth;
  const height = window.innerHeight;
  const show = width <= 640 && height <= 360 && frame.width > 160 &&
    (game.state === 'play' || game.state === 'between');
  view.hidden = !show;
  if (!show) return;
  const size = 48, gap = 7;
  const wire = view.firstElementChild;
  if (wire.width !== width || wire.height !== height) {
    wire.width = width;
    wire.height = height;
  }
  const brush = wire.getContext('2d');
  brush.clearRect(0, 0, width, height);
  const active = new Set();
  rows.forEach((cards, row) => {
    const left = Math.round(frame.left + (frame.width - cards.length * size - (cards.length - 1) * gap) / 2);
    const top = row === 0 ? 2 : height - size - 2;
    cards.forEach((card, index) => {
      const id = 'jiangnan-rail-' + card.id;
      active.add(id);
      let node = document.getElementById(id);
      if (!node) {
        node = document.createElement('img');
        node.id = id;
        node.alt = '';
        view.append(node);
      }
      if (node.getAttribute('src') !== card.src) node.src = card.src;
      node.classList.toggle('earned', !!card.earned);
      const x = left + index * (size + gap);
      Object.assign(node.style, {left: x + 'px', top: top + 'px'});
      const boardX = frame.left + card.x * frame.width / 1280;
      const boardY = frame.top + card.y * frame.height / 720;
      brush.strokeStyle = card.earned ? '#115746' : '#586d5a';
      brush.lineWidth = 1;
      brush.beginPath();
      brush.moveTo(x + size / 2, row === 0 ? top + size : top);
      brush.lineTo(boardX, boardY);
      brush.stroke();
    });
  });
  for (const node of view.querySelectorAll('img')) if (!active.has(node.id)) node.remove();
}
const drawOriginal = activity.draw;
activity.draw = (game, canvas) => {
  drawOriginal(game, canvas);
  const {w, level} = game.data;
  const round = level?.rounds[w.round];
  if (!round) {
    if (w?.caught) compactPictureRail(game, [[{id: w.caught.token, src: config.art.icons[w.caught.token], x: w.caught.x, y: 250, earned: true}]]);
    return;
  }
  const cards = round.cards.map((key, index) => {
    const gap = round.cards.length === 2 ? 310 : 238;
    const center = 640 + (index - (round.cards.length - 1) / 2) * gap;
    const drift = Math.sin(w.t * level.pace + index * 1.48 + w.round * .9) * level.drift;
    return {id: key, src: config.art.icons[key], x: center + drift, y: 250, earned: false};
  });
  compactPictureRail(game, [cards]);
};
K.game(activity);
