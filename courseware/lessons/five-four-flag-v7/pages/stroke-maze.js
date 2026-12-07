const route = ['A', 'B', 'C'];
const steps = ['maze-across', 'maze-down', 'maze-hook', 'maze-exit'];
const config = {
  title: '开小车接笔画',
  sub: '按箭头开车。先横，再斜，最后接小钩。',
  doneText: '横、斜、钩接成连续的一笔。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:schoolyard-base__',
    frames: ['__IMG:play-rover__', '__IMG:play-rover-active__'],
    sticker: '__IMG:wind-grid__',
    icons: {A: '__IMG:maze-across__', B: '__IMG:maze-down__', C: '__IMG:maze-hook__'}
  },
  levels: [
    {map: ['#########', '#SA....E#', '#..#.#..#', '#..B.C..#', '#########'], route, step: .34},
    {map: ['#########', '#S.C...E#', '#...#+..#', '#B....A.#', '#.......#', '#########'], route, step: .29,
      patrols: [{y: 4, from: 2, to: 6, speed: 1}]},
    {map: ['###########', '#S.C..+..E#', '#.#.###.#.#', '#A........#', '#...B.....#', '###########'], route, step: .25,
      patrols: [{y: 3, from: 2, to: 7, speed: 1.3}]}
  ].map(level => ({...level, listenOnly: true})),
  cues: Array.from({length: 3}, () => ({
    steps, goal: steps[0], hint: 'maze-hint', hint2: 'maze-more', praise: 'maze-praise'
  }))
};

K.ready({title: config.title, sub: config.sub, img: '__IMG:ceremony-school__'});

// Enlarge the same in-game visual cards without handling input or score.
function compactPictureRail(game, rows) {
  let view = document.querySelector('#flag-compact-pictures');
  if (!view) {
    view = document.createElement('div');
    view.id = 'flag-compact-pictures';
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
      const id = 'flag-rail-' + card.id;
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

const activity = K.gameTemplates.bubbleMaze(config);
const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;
  const cards = level.route.map((key, index) => {
    const row = level.map.findIndex(line => line.includes(key));
    const column = level.map[row].indexOf(key);
    return {id: key.toLowerCase(), src: config.art.icons[key],
      x: w.ox + (column + .5) * 67, y: w.oy + (row + .5) * 67, earned: index < w.i};
  });
  cards.sort((a, b) => a.x - b.x || a.y - b.y);
  compactPictureRail(game, [cards]);
};
K.game(activity);
