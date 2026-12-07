const art = {
  backdrop: '__IMG:cover__',
  sticker: '__IMG:stand-calm__',
  frames: ['__IMG:play-rover__', '__IMG:play-rover-active__'],
  icons: {A: '__IMG:stand-calm__', B: '__IMG:sit-stable__', C: '__IMG:walk-balanced__', D: '__IMG:lie-relaxed__'}
};
const levels = [
  {map: ['#########', '#SA....E#', '#..#.#..#', '#..B....#', '#########'], route: ['A','B'], step: .34},
  {map: ['#########', '#S.C...E#', '#...#+..#', '#B....A.#', '#.......#', '#########'], route: ['A','B','C'],
    step: .29, patrols: [{y: 4, from: 2, to: 6, speed: 1}]},
  {map: ['###########', '#S.C..+..E#', '#.#.###.#.#', '#A.......D#', '#...B.....#', '###########'], route: ['A','B','C','D'],
    step: .24, patrols: [{y: 3, from: 2, to: 7, speed: 1.3}]}
].map(level => ({...level, listenOnly: true}));
const cueFor = {A:'pose-stand',B:'pose-sit',C:'pose-walk',D:'pose-lie'};
const cues = levels.map(level => ({
  goal: cueFor[level.route[0]], steps: [...level.route.map(key => cueFor[key]), 'pose-exit'],
  hint: 'pose-help', hint2: 'pose-help-more', praise: 'pose-praise'
}));
K.ready({title: '开车串起四张姿势图', sub: '按箭头开车，按顺序接动作图。挡板可以吹泡泡打开。'});
const activity = K.gameTemplates.bubbleMaze({levels, art, cues, voiceLead: true, stepVoiceLead: true, doneText: '儿歌的动作串起来了。'});

// Physical-size copies of the live game pictures, without input or scoring.
function compactPictureRail(game, rows) {
  let view = document.querySelector('#body-compact-pictures');
  if (!view) {
    view = document.createElement('div');
    view.id = 'body-compact-pictures';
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
      const id = 'body-rail-' + card.id;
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
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;
  const cards = level.route.map((key, index) => {
    const row = level.map.findIndex(line => line.includes(key));
    const column = level.map[row].indexOf(key);
    return {id: key.toLowerCase(), src: art.icons[key], x: w.ox + (column + .5) * 67,
      y: w.oy + (row + .5) * 67, earned: index < w.i};
  });
  cards.sort((a, b) => a.x - b.x || a.y - b.y);
  compactPictureRail(game, [cards]);
};
K.game(activity);
