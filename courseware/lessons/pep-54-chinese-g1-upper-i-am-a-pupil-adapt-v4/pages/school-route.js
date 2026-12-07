const config = {
  title: '开泡泡车接上学照片',
  sub: '听清先后，把照片一路接起来。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:school-route-backdrop__',
    sticker: '__IMG:school-sticker__',
    frames: ['__IMG:school-rover__', '__IMG:school-rover-move__'],
    icons: {
      A: '__IMG:route-home-pack__', B: '__IMG:route-leave-home__',
      C: '__IMG:route-at-school__'
    }
  },
  levels: [
    {map: ['#########', '#S.A.B.E#', '#......##', '#.....C.#', '#########'], step: .34},
    {map: ['#########', '#S...C.E#', '#....#..#', '#A...B..#', '#.......#', '#########'],
      step: .29, patrols: [{y: 4, from: 2, to: 6, speed: .85}]},
    {map: ['###########', '#S..A.+..E#', '#.##.####.#', '#C.......B#', '#.........#', '###########'],
      step: .25, patrols: [{y: 4, from: 2, to: 7, speed: 1.1}]}
  ].map(level => ({...level, route: ['A', 'B', 'C'], listenOnly: true})),
  cues: Array.from({length: 3}, () => ({
    steps: ['route-pack', 'route-door', 'route-school', 'route-flag'],
    goal: 'route-pack', hint: 'route-hint', hint2: 'route-help', praise: 'route-praise'
  }))
};
K.ready({title: config.title, sub: config.sub});
const activity = K.gameTemplates.bubbleMaze(config);
const originalSetup = activity.setup;
activity.setup = game => {
  originalSetup(game);
  game.follow('#pupil-route-listen', () => ({x: 605, y: 18, w: 70, h: 58}));
};
// The same card and the same board location are projected from the active
// classical game state. This visual layer has no input or scoring handlers.
function compactPictureRail(game, rows) {
  let view = document.querySelector('#pupil-compact-pictures');
  if (!view) {
    view = document.createElement('div');
    view.id = 'pupil-compact-pictures';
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
      const id = 'pupil-rail-' + card.id;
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
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w, level} = game.data;
  if (!w || !level) return;
  const cards = level.route.map((key, index) => {
    const row = level.map.findIndex(line => line.includes(key));
    const column = level.map[row].indexOf(key);
    return {id: key.toLowerCase(), src: config.art.icons[key],
      x: w.ox + (column + .5) * 67, y: w.oy + (row + .5) * 67, earned: index < w.i};
  });
  compactPictureRail(game, [cards]);
};
K.game(activity);
