const art = {
  backdrop: '__IMG:schoolyard-base__',
    frames: ['__IMG:play-rover__', '__IMG:play-rover-active__'],
  sticker: '__IMG:ceremony-school__',
  icons: {
    country: '__IMG:glyph-country__',
    return: '__IMG:glyph-return__',
    center: '__IMG:glyph-center__',
    day: '__IMG:glyph-day__',
    leaf: '__IMG:glyph-leaf__',
    mouth: '__IMG:glyph-mouth__'
  }
};

const item = (x, y, token, group) => ({x, y, token, group});
const dock = (x, y, sample, group) => ({x, y, sample, group});
const levels = [
  {
    map: ['########', '#......#', '#S.....#', '#......#', '########'],
    step: .34,
    items: [item(2, 2, 'return', 'frame'), item(5, 3, 'leaf', 'other')],
    docks: [dock(3, 2, 'country', 'frame'), dock(2, 3, 'center', 'other')]
  },
  {
    map: ['#########', '#.......#', '#..#....#', '#.S.....#', '#.......#', '#########'],
    step: .28,
    items: [item(4, 2, 'country', 'frame'), item(4, 4, 'center', 'other'), item(3, 3, 'return', 'frame')],
    docks: [dock(6, 2, 'return', 'frame'), dock(7, 4, 'leaf', 'other'), dock(6, 3, 'country', 'frame')]
  },
  {
    map: ['##########', '#........#', '#..#.....#', '#.S......#', '#....#...#', '#........#', '##########'],
    step: .23,
    items: [item(4, 3, 'center', 'other'), item(7, 4, 'country', 'frame'), item(4, 2, 'return', 'frame'), item(4, 5, 'mouth', 'other')],
    docks: [dock(7, 3, 'leaf', 'other'), dock(8, 4, 'return', 'frame'), dock(8, 2, 'country', 'frame'), dock(7, 5, 'center', 'other')]
  }
];
const cues = levels.map(() => ({
  goal: 'frame-goal', hint: 'frame-hint', hint2: 'frame-more', praise: 'frame-praise'
}));
K.ready({title: '推车送字卡', sub: '完整围住里面的是一组。按箭头，从卡片背后推。', img: '__IMG:ceremony-school__'});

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

const activity = K.gameTemplates.sortingDepot({voiceLead: true, cues, art, levels, doneText: '字卡送到各自的托盘。'});
const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;
  const columns = level.map[0].length;
  const point = position => {
    const cell = position < 0 ? -1 - position : position;
    return {x: w.ox + (cell % columns + .5) * w.s, y: w.oy + (Math.floor(cell / columns) + .5) * w.s};
  };
  const cards = level.items.map((item, i) => ({
    id: 'item-' + i, src: art.icons[item.token], earned: w.state.items[i] < 0, ...point(w.state.items[i])
  }));
  const docks = level.docks.map((dock, i) => {
    const cell = dock.y * columns + dock.x;
    return {id: 'dock-' + i, src: art.icons[dock.sample], earned: w.state.items.includes(-1 - cell), ...point(cell)};
  });
  compactPictureRail(game, [cards, docks]);
};
K.game(activity);
