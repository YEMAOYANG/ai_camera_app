const config = {
  title: '听方向，引小鱼绕莲叶',
  sub: '把中间的大莲叶作起点。听清方向再游过去。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:game-backdrop__',
    sticker: '__IMG:pond-sticker__',
    frames: ['__IMG:fish-frame__','__IMG:fish-move__'],
    icons: {
      A: '__IMG:direction-east__', B: '__IMG:direction-west__',
      C: '__IMG:direction-south__', D: '__IMG:direction-north__'
    },
  },
  levels: [
    {map: ['#########','#.....E.#','#.......#','#SB.#.A.#','#.......#','#.......#','#########'],
      route: ['A','B'], step: .36},
    {map: ['#########','#...D.E.#','#..#....#','#S..#.A.#','#.......#','#...C...#','#########'],
      route: ['C','D','A'], step: .30, patrols: [{y: 4, from: 2, to: 5, speed: .86}]},
    {map: ['#########','#...D.E.#','#.#.+.#.#','#SB.#.A.#','#.......#','#...C...#','#########'],
      route: ['A','B','C','D'], step: .25, patrols: [{y: 4, from: 2, to: 6, speed: 1.12}]}
  ].map(level => ({...level, listenOnly: true})),
};
const directionCue = {A: 'east', B: 'west', C: 'south', D: 'north'};
config.cues = config.levels.map(level => ({
  goal: directionCue[level.route[0]], steps: [...level.route.map(id => directionCue[id]), 'fish-exit'],
  hint: 'fish-hint', hint2: 'fish-help', praise: 'fish-praise'
}));
const landmark = new Image();
landmark.src = '__IMG:center-lotus__';
const gridSize = 67;
const point = (w, x, y) => ({x: w.ox + (x + .5) * gridSize, y: w.oy + (y + .5) * gridSize});
const target = (w, x, y) => {
  const p = point(w, x, y);
  return {x: p.x - gridSize / 2, y: p.y - gridSize / 2, w: gridSize, h: gridSize};
};
K.ready({title: config.title, sub: config.sub});
const activity = K.gameTemplates.bubbleMaze(config);
const setup = activity.setup;
activity.setup = game => {
  setup(game);
  game.follow('#jiangnan-pond-center', () => game.data.w ? target(game.data.w, 4, 3) : null);
  game.follow('#jiangnan-compass-east', () => game.data.w ? target(game.data.w, 6, 3) : null);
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
  if (!w || !level) return;
  if (landmark.complete && landmark.naturalWidth > 0) {
    const p = target(w, 4, 3);
    canvas.drawImage(landmark, p.x, p.y, p.w, p.h);
  }
  const cards = level.route.map((key, index) => {
    const row = level.map.findIndex(line => line.includes(key));
    const col = level.map[row].indexOf(key);
    return {id: key.toLowerCase(), src: config.art.icons[key], ...point(w, col, row), earned: index < w.i};
  });
  compactPictureRail(game, [cards]);
};
K.game(activity);
